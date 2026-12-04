#!/usr/bin/env node
// Disposable Git-backed static serving target for exercising the generated GitHub event chain.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const action = process.argv[2],
  input = JSON.parse(readFileSync(0, 'utf8'));
const credential = JSON.parse(process.env.HARNESS_DEPLOY_CREDENTIAL);
const dir = mkdtempSync(join(tmpdir(), 'hosted-target-')),
  store = join(dir, 'target');
const digest = (bytes) => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
try {
  assert.equal(credential.repository, 'alta7700/harness-ci-delivery-target');
  assert(['dev', 'test', 'prod'].includes(credential.environment));
  const names = ['dev', 'test', 'prod'];
  const key = join(dir, 'id'),
    hosts = join(dir, 'hosts');
  writeFileSync(key, credential.key, { mode: 0o600 });
  writeFileSync(hosts, credential.hosts);
  const remote = 'git@github.com:' + credential.repository + '.git';
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    GIT_SSH_COMMAND:
      'ssh -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=' +
      hosts +
      ' -i ' +
      key
  };
  const git = (cwd, ...args) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(dir, 'clone', '--quiet', '--single-branch', '--branch', 'serving', remote, store);
  const before = git(store, 'rev-parse', 'HEAD');
  const save = (path, bytes) => {
    writeFileSync(join(store, path), bytes);
    git(store, 'add', '--', path);
    git(
      store,
      '-c',
      'user.name=Workshop target',
      '-c',
      'user.email=target@example.invalid',
      'commit',
      '--quiet',
      '-m',
      action + ' ' + (input.target ?? 'artifact')
    );
    git(
      store,
      'push',
      '--quiet',
      '--force-with-lease=refs/heads/serving:' + before,
      'origin',
      'HEAD:refs/heads/serving'
    );
  };
  const objects = join(store, 'registry');
  mkdirSync(objects, { recursive: true });
  const artifact = (id) => {
    assert.match(id, /^sha256:[0-9a-f]{64}$/);
    return join(objects, id.slice(7));
  };
  let reply;
  if (action === 'publish') {
    const bytes = readFileSync(input.archive);
    assert.equal(digest(bytes), input.digest);
    const file = artifact(input.digest);
    if (!existsSync(file)) save('registry/' + input.digest.slice(7), bytes);
    assert.equal(digest(readFileSync(file)), input.digest);
    reply = { digest: input.digest };
  } else {
    assert(names.includes(input.target));
    const path = input.target + '.json';
    const target = existsSync(join(store, path))
      ? JSON.parse(readFileSync(join(store, path), 'utf8'))
      : { fence: 0, operation: null, source: null, digest: null, migration: 0 };
    if (action === 'observe' || action === 'smoke') {
      let ok = false;
      if (target.digest) {
        const bytes = readFileSync(artifact(target.digest));
        assert.equal(digest(bytes), target.digest);
        const html = execFileSync('tar', ['-xOf', '-', './desk/index.html'], { input: bytes });
        const server = createServer((req, res) => {
          if (req.url !== '/desk') {
            res.writeHead(404);
            res.end();
            return;
          }
          res.setHeader('content-type', 'text/html');
          res.setHeader('x-release-digest', target.digest);
          res.end(html);
        });
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        try {
          const resp = await fetch('http://127.0.0.1:' + server.address().port + '/desk');
          ok =
            resp.ok &&
            resp.headers.get('x-release-digest') === target.digest &&
            (await resp.text()).includes('Workshop repair desk');
        } finally {
          await new Promise((done) => server.close(done));
        }
      }
      reply = { ...target, ok, ready: ok, settled: true };
    } else {
      assert.equal(
        input.target,
        credential.environment,
        'The target credential belongs to a different environment'
      );
      assert(
        Number.isSafeInteger(input.fence) &&
          (input.fence > target.fence ||
            (input.fence === target.fence && input.operation === target.operation)),
        'Stale operation'
      );
      if (action === 'compatible') reply = { ok: target.migration === 1 };
      else {
        assert(['migrate', 'deploy', 'fence'].includes(action));
        if (action === 'deploy') {
          assert.equal(input.fence, target.fence);
          assert.equal(input.operation, target.operation);
          assert.equal(target.migration, 1);
          assert.equal(digest(readFileSync(artifact(input.digest))), input.digest);
          target.source = input.source;
          target.digest = input.digest;
        }
        target.fence = input.fence;
        target.operation = input.operation;
        if (action === 'migrate') target.migration = 1;
        save(path, JSON.stringify(target) + '\n');
        reply = { ...target, settled: true };
      }
    }
  }
  console.log(JSON.stringify(reply));
} catch (error) {
  // Avoid exposing SSH diagnostics, environment data, or Git credentials in a public receipt.
  console.error('Disposable target failed at ' + action + ' (' + (error.code ?? error.name) + ')');
  process.exitCode = 2;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
