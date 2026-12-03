import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commit, git, put, read, root } from './history.mjs';

const [consumer, projectModules, evidence] = process.argv.slice(2).map(p => resolve(p));
if (!evidence || !process.env.HARNESS_POSTGRES_URL)
  throw Error('Supply the installed checker directory, project node_modules, evidence directory and test database');
mkdirSync(evidence, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'transfer-verification-'));
const app = join(temp, 'library');
const change = 'move-copy-between-shelves';
const base = '5ca9d219e522cbc4b6c8a512d53862a7374cefec';
const cli = join(consumer, 'node_modules/architecture-harness/dist/driver/cli.js');
const env = { ...process.env, HARNESS_GREENFIELD_TOOLS: join(consumer, 'node_modules/architecture-harness-greenfield-tools') };
function check(name, stage, head, expected) {
  const command = stage ? ['gate', stage] : ['check'];
  const result = spawnSync(process.execPath, [cli, ...command, '--base', base, '--head', head,
    '--change', change, '--format', 'json'], { cwd: app, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 850000 });
  if (result.error) throw result.error;
  writeFileSync(join(evidence, name + '.json'), result.stdout);
  const report = JSON.parse(result.stdout);
  console.log(name, base, head, report.verdict);
  assert.equal(result.status, report.verdict.exit);
  assert.equal(result.status, expected);
  return report;
}
try {
  git(temp, 'clone', '-q', '-b', 'move-implementation', join(root, 'examples/library-history/library.bundle'), app);
  const implementation = git(app, 'rev-parse', 'HEAD');
  assert.equal(git(app, 'rev-parse', 'origin/move-binding-approval'), base);
  git(app, 'merge-base', '--is-ancestor', base, implementation);
  const before = check('pre-apply', 'apply', base, 0);
  assert.equal(before.evidence.lifecycle.checked.length, 22);
  const actual = check('implementation', null, implementation, 0);
  assert.equal(actual.required.length, actual.adapterResults.length);
  assert.equal(actual.evidence.transactions.observed.filter(row => row.command === 'Storage.moveCopy').length, 3);
  const pending = check('before-independent-verdict', 'accept-readiness', implementation, 2);
  assert.equal(git(app, 'ls-tree', implementation, '--', 'architecture/decisions/' + change + '/verdict.json'), '');
  assert.ok(pending.evidence.conformance.gaps.length > 0);

  const path = 'apps/api/src/modules/storage/presentation/http/routes.ts';
  const source = read(app, path);
  for (const [name, original, replacement] of [
    ['missing-conflict', "409: json(\n      z.object({ code: z.enum(['SHELF_FULL', 'COPY_MOVED'])", "418: json(\n      z.object({ code: z.enum(['SHELF_FULL', 'COPY_MOVED'])"],
    ['widened-conflict', "['SHELF_FULL', 'COPY_MOVED']", "['SHELF_FULL', 'COPY_MOVED', 'OTHER_CONFLICT']"]
  ]) {
    git(app, 'switch', '-q', '--detach', implementation);
    assert.equal(source.split(original).length, 2);
    put(app, path, source.replace(original, replacement));
    symlinkSync(projectModules, join(app, 'node_modules'), 'dir');
    execFileSync('npm', ['run', 'contracts'], { cwd: app, stdio: 'inherit' });
    unlinkSync(join(app, 'node_modules'));
    const mutation = commit(app, 'Exercise ' + name + ' on the approved shelf transfer');
    const result = check(name, null, mutation, 1);
    assert.ok(result.evidence.contracts.blocking.some(f => f.location.endsWith('/move 409') &&
      f.reason === 'Missing or changed public response guarantee'));
  }
  const submitted = git(app, 'rev-parse', 'origin/feature/move-copy-between-shelves');
  const accepted = git(app, 'rev-parse', 'origin/move-acceptance');
  const ready = git(app, 'rev-parse', 'origin/move-archive-ready');
  const decision = JSON.parse(git(app, 'show', accepted + ':architecture/decisions/' + change + '/acceptance.json'));
  assert.equal(decision.implementation, implementation);
  check('accept-readiness', 'accept-readiness', decision.verdict, 0);

  const incomplete = check('archive-before-model', 'archive', accepted, 2);
  assert.ok(incomplete.evidence.conformance.gaps.some(message => message.includes('model-sync.json')));
  const prepared = check('archive-ready', 'archive', ready, 0);
  const archived = check('archive-relocated', 'archive', submitted, 0);
  const active = 'openspec/changes/' + change;
  assert.equal(git(app, 'ls-tree', submitted, '--', active), '');
  const archivedDir = archived.evidence.lifecycle.dir;
  assert.match(archivedDir, /^openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-move-copy-between-shelves$/);
  const locator = JSON.parse(git(app, 'show', submitted + ':' + archivedDir + '/model-sync.json'));
  const receipts = archived.evidence.conformance.receipts;
  assert.deepEqual(receipts, prepared.evidence.conformance.receipts);
  assert.equal(receipts.acceptance, accepted);
  assert.equal(receipts.model, locator.model.commit + ':' + locator.model.path);
  assert.equal(receipts.implementation, implementation);
  assert.equal(receipts.review, decision.verdict);
  assert.deepEqual(archived.evidence.lifecycle.checked, before.evidence.lifecycle.checked);
  assert.equal(git(app, 'rev-parse', submitted + '^{tree}'), git(root, 'rev-parse', 'HEAD:examples/library'));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
