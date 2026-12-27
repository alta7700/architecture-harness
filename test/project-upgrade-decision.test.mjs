import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitFiles, encode, portWorkflow, publishLocal } from '../profiles/greenfield/upgrade/proposal.mjs';
import {
  adoptionPayload,
  externalRecord,
  integrate,
  ownerStatement,
  recordDecision,
  recordReview,
} from '../profiles/greenfield/upgrade/decision.mjs';
import { digest } from '../profiles/greenfield/upgrade/project.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'harness-upgrade-decision-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const project = join(dir, 'project');
  mkdirSync(project);
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: project, encoding: 'utf8' },
    ).trim();
  git('init', '-qb', 'dev');
  mkdirSync(join(project, '.architecture'));
  const prior = {
    id: 'old',
    maintainer: 'owner',
    reviewer: 'reviewer',
    hard: [{ id: 'pinned' }],
    exceptions: [],
    deltas: [],
    acceptedApplication: 'prior',
  };
  writeFileSync(join(project, '.architecture/adoption.json'), encode(prior));
  git('add', '.');
  git('commit', '-qm', 'Initial fixture');
  const base = git('rev-parse', 'HEAD');
  const files = new Map([['input.json', { mode: '100644', bytes: encode({ release: 'new' }) }]]);
  const origin = commitFiles(project, base, files, 'Settings');
  const ref = 'refs/heads/harness/upgrade/dev/0.3.1',
    baseRef = 'refs/heads/dev';
  const context = {
    base,
    origin,
    reviewer: 'reviewer',
    maintainer: 'owner',
    target: '0.3.1',
    evidenceSha256: 'd'.repeat(64),
  };
  function record(name, value) {
    const path = join(dir, name),
      bytes = encode(value);
    writeFileSync(path, bytes);
    return externalRecord(project, path, digest(bytes));
  }
  const r = record('review', {
    ...context,
    role: 'reviewer',
    actor: 'reviewer',
    verdict: 'approve',
    date: '2026-12-10',
    reason: 'Reviewed the fixture',
  });
  const review = recordReview(project, context, r),
    payload = adoptionPayload(project, context, review);
  const owner = record('owner', ownerStatement(context, review, payload));
  const decision = recordDecision(project, context, review, payload, owner);
  return { project, git, baseRef, ref, base, origin, context, review, payload, owner, decision, r, prior };
}
test('exact independent records protect the decision payload and permit guarded local integration', (t) => {
  const { project, git, baseRef, ref, base, origin, context, review, payload, owner, decision, r, prior } =
    fixture(t);
  for (const key of ['hard', 'deltas', 'exceptions', 'acceptedApplication'])
    assert.deepEqual(JSON.parse(payload.bytes)[key], prior[key]);
  assert.throws(() => recordReview(project, { ...context, evidenceSha256: 'e'.repeat(64) }, r), /candidate/);
  assert.throws(
    () =>
      recordDecision(
        project,
        context,
        review,
        { ...payload, bytes: encode({ ...JSON.parse(payload.bytes), exceptions: [{}] }) },
        owner,
      ),
    /payload/,
  );
  assert.throws(
    () =>
      recordDecision(project, context, review, payload, {
        value: { ...owner.value, adoptionSha256: '0'.repeat(64) },
      }),
    /authorized/,
  );
  publishLocal(project, baseRef, base, ref, origin);
  publishLocal(project, baseRef, base, ref, origin);
  assert.throws(() => publishLocal(project, baseRef, base, ref, decision), /diverged/);
  writeFileSync(join(project, 'personal.txt'), 'preserved');
  writeFileSync(join(project, 'input.json'), 'collision');
  assert.throws(() => integrate(project, baseRef, base, decision), /collides/);
  assert.equal(git('rev-parse', 'HEAD'), base);
  rmSync(join(project, 'input.json'));
  integrate(project, baseRef, base, decision);
  assert.equal(git('rev-parse', 'HEAD'), decision);
  assert.equal(git('diff', '--cached', '--name-only'), '');
  assert.equal(git('diff', '--name-only'), '');
  assert.equal(readFileSync(join(project, 'personal.txt'), 'utf8'), 'preserved');
  assert.deepEqual(JSON.parse(readFileSync(join(project, 'input.json'))), { release: 'new' });
  assert.throws(() => integrate(project, baseRef, base, decision), /moved/);
});
test('a customization can survive a template update without changing status authority', () => {
  const workflow =
    'jobs:\n  application:\n    timeout-minutes: 50\n    steps:\n      - uses: actions/upload-artifact@pin\n  head-status:\n    permissions: { statuses: write }\n';
  const custom = workflow
    .replace('50', '55')
    .replace(
      '      - uses:',
      "      - name: Fixture notice\n        run: echo 'Collected fixture'\n      - uses:",
    );
  assert.equal(portWorkflow(workflow, custom, workflow.replace('@pin', '@pin'), 'file'), custom);
  assert.throws(
    () => portWorkflow(workflow, workflow.replace('statuses: write', 'contents: write'), workflow, 'file'),
    /head-status/,
  );
});

test('hosted identities bind authenticated actors, project roles, revisions and exact payloads', async () => {
  const { validateAuthority, matchDecision } = await import('../profiles/greenfield/upgrade/hosted.mjs');
  const role = (projectActor, id) => ({ projectActor, id, login: 'actor-' + id });
  const auth = {
    engine: 'e'.repeat(40),
    target: 'dev',
    requiredStatus: 'architecture-harness/project',
    reviewer: role('independent reviewer', 1),
    maintainer: role('project owner', 2),
  };
  const adopted = { reviewer: 'independent reviewer', maintainer: 'project owner' };
  validateAuthority(auth, adopted, auth.engine, 'dev');
  assert.throws(
    () => validateAuthority({ ...auth, reviewer: auth.maintainer }, adopted, auth.engine, 'dev'),
    /identity/,
  );
  const sha = 'a'.repeat(40),
    hash = 'c'.repeat(64),
    body = 'Harness review ' + sha + ' ' + hash;
  const comment = { id: 123, user: { id: 1, login: 'actor-1' }, body };
  assert.equal(matchDecision([comment], auth.reviewer, 'review', sha, hash).commentId, 123);
  for (const rows of [
    [],
    [{ ...comment, user: { login: 'actor-1', id: 10 } }],
    [comment, { ...comment, id: 124, body: body + ' revoked' }],
  ])
    assert.throws(() => matchDecision(rows, auth.reviewer, 'review', sha, hash), /authenticated/);
});

test('prospective join checks the independently measured application database, journal and checker', async () => {
  const { verifyProspectivePair } = await import('../profiles/greenfield/upgrade/verification.mjs');
  const evidence = {
    base: 'a',
    origin: 'b',
    installation: { id: 'pin' },
    database: { server: '180007', schemaSha256: 'c', appliedOrder: ['001'] },
  };
  verifyProspectivePair({ ...evidence, database: { ...evidence.database, server: '180006' } }, evidence);
  for (const changed of [
    { installation: { id: 'old' } },
    { origin: 'd' },
    { database: { ...evidence.database, appliedOrder: [] } },
  ])
    assert.throws(() => verifyProspectivePair({ ...evidence, ...changed }, evidence), /observations differ/);
});

test('final baseline compares all database evidence across supported PostgreSQL 18 patch releases', async () => {
  const { matchingBaselineDatabase } = await import('../profiles/greenfield/transitions/join.mjs');
  const db = {
    version: 1,
    server: '180007',
    schemaSha256: 'c',
    businessSchemaSha256: 'd',
    appliedOrder: ['001'],
  };
  assert.ok(matchingBaselineDatabase(db, { ...db, server: '180006' }));
  for (const altered of [{ server: '170007' }, { schemaSha256: 'e' }, { appliedOrder: [] }])
    assert.equal(matchingBaselineDatabase(db, { ...db, ...altered }), false);
});

test('hosted decision requires an authenticated original unedited comment', async () => {
  const { verifyAuthoredComment } = await import('../profiles/greenfield/upgrade/hosted.mjs');
  const record = { commentId: 12, actor: 'owner', revision: 'a', sha256: 'b' };
  const live = {
    databaseId: 12,
    author: { login: 'owner' },
    body: 'Harness adoption a b',
    lastEditedAt: null,
    editor: null,
    includesCreatedEdit: false,
  };
  assert.equal(verifyAuthoredComment(record, live, 'adoption'), record);
  for (const changed of [
    { lastEditedAt: '2026-12-10' },
    { editor: { login: 'moderator' } },
    { includesCreatedEdit: true },
    { body: 'different' },
  ])
    assert.throws(
      () => verifyAuthoredComment(record, { ...live, ...changed }, 'adoption'),
      /original unedited/,
    );
});

test('protected hosted admission requires one required status bound to its actual publisher', async () => {
  const { requireStatusPublisher, contextName } = await import('../profiles/greenfield/upgrade/hosted.mjs');
  const app = { slug: 'github-actions', id: 15368 },
    entry = { context: contextName, app_id: app.id };
  requireStatusPublisher({ strict: true, checks: [entry] }, app);
  for (const checks of [
    [],
    [entry, entry],
    [{ ...entry, app_id: null }],
    [{ ...entry, app_id: 345 }],
    [{ ...entry, context: 'other' }],
  ])
    assert.throws(() => requireStatusPublisher({ strict: true, checks }, app), /GitHub Actions/);
});

test('first use rejects a mismatched cached engine and leaves the target untouched', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { project, git, base } = fixture(t);
  const launcher = fileURLToPath(new URL('../bin/harness', import.meta.url));
  const engine = readFileSync(launcher, 'utf8').match(/const engine\s*=\s*'([a-f0-9]{40})'/)[1];
  const cache = join(project, '..', 'cache'),
    mirror = join(cache, 'architecture-harness', 'objects.git');
  mkdirSync(mirror, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', mirror]);
  execFileSync('git', ['-C', mirror, 'fetch', '--quiet', project, base + ':refs/heads/engine-' + engine]);
  const attempt = spawnSync(process.execPath, [launcher, 'upgrade', '--to', '0.3.1'], {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, XDG_CACHE_HOME: cache },
  });
  assert.equal(attempt.status, 2);
  assert.match(attempt.stderr, /Corrupt cached release identity/);
  assert.equal(git('rev-parse', 'dev'), base);
});
test('a concurrent review ref update preserves the winning candidate and tracked edits', async (t) => {
  const { spawn } = await import('node:child_process');
  const { project, git, baseRef, ref, base, origin, decision } = fixture(t);
  writeFileSync(join(project, '.architecture/adoption.json'), 'local changes');
  const module = new URL('../profiles/greenfield/upgrade/proposal.mjs', import.meta.url).href;
  const program =
    'import {publishLocal} from ' + JSON.stringify(module) + ';publishLocal(...process.argv.slice(1));';
  const push = (sha) =>
    new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ['--input-type=module', '-e', program, project, baseRef, base, ref, sha],
        { stdio: 'ignore' },
      );
      child.on('error', reject);
      child.on('close', resolve);
    });
  const result = await Promise.all([push(origin), push(decision)]);
  assert.deepEqual(result.sort(), [0, 1]);
  const winner = git('rev-parse', ref);
  assert.ok([origin, decision].includes(winner));
  publishLocal(project, baseRef, base, ref, winner);
  assert.throws(() => integrate(project, baseRef, base, decision), /edits/);
  assert.equal(git('rev-parse', 'dev'), base);
  assert.equal(readFileSync(join(project, '.architecture/adoption.json'), 'utf8'), 'local changes');
});

test('PR reuse selects the event head in the intended repository', async () => {
  const { matchingPR } = await import('../profiles/greenfield/upgrade/hosted.mjs');
  const fork = { url: 'fork', headRefOid: 'same', isCrossRepository: true };
  const origin = { url: 'origin', headRefOid: 'same', isCrossRepository: false };
  assert.equal(matchingPR([fork], 'same'), undefined);
  assert.equal(matchingPR([fork, origin], 'same'), origin);
  assert.throws(() => matchingPR([fork, origin], 'different'), /head differs/);
});
