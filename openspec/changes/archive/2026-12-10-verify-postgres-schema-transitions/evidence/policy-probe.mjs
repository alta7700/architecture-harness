import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Arguments: checkout of kit 8b2ca49, installed 0.2.1 checker and prepared public Astro rehearsal.
const [kit, checker, fixture] = process.argv.slice(2).map((arg) => resolve(arg));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const load = (file) => import(pathToFileURL(file));
const { git, commit, json } = await load(join(kit, 'scripts/history.mjs'));
const { verifyPair } = await load(join(kit, 'profiles/greenfield/astro/join.mjs'));
assert.equal(git(kit, 'rev-parse', 'HEAD'), '8b2ca4977248c678f86e39fa0ea3fda110b203e0');
const release = read(join(kit, 'profiles/greenfield/astro/release.json'));
for (const [file, hash] of Object.entries(release.archives)) {
  assert.equal(sha(readFileSync(join(checker, file))), hash);
}
const dist = join(checker, 'node_modules/architecture-harness/dist');
const { Snapshot } = await load(join(dist, 'driver/git.js'));
const { resolvePolicy } = await load(join(dist, 'driver/policy.js'));
const { verifyInstallation } = await load(join(dist, 'driver/installation.js'));
const { digest } = await load(join(dist, 'core/public.js'));
const history = read(join(fixture, 'history.json'));
const temporary = mkdtempSync(join(tmpdir(), 'harness-transition-policy-'));
const previous = process.cwd();
process.on('exit', () => {
  process.chdir(previous);
  rmSync(temporary, { recursive: true, force: true });
});
const project = join(temporary, 'library');
execFileSync('git', ['clone', '--quiet', '--no-hardlinks', join(fixture, 'consumer'), project]);
git(project, 'switch', '--quiet', '--detach', history.base);
process.chdir(project);
const old = new Snapshot(history.base);
assert.deepEqual(verifyInstallation(old.read('.architecture/runner.json')), read(join(checker, 'runner.json')));
const file = '.architecture/project.json';
const before = old.json(file);
const after = structuredClone(before);
const moduleRoot = 'apps/api/src/modules/loans';
after.contexts.Loans = { root: moduleRoot, role: 'business', publicEntry: moduleRoot + '/public.ts' };
const adoptionFile = '.architecture/adoption.json';
const adoption = old.json(adoptionFile);
const change = 'add-library-loans';
adoption.deltas.push({
  id: 'public-fixture-only',
  reviewer: 'fixture-reviewer',
  maintainer: 'fixture-owner',
  change,
  file,
  pointer: '/contexts/Loans',
  before: digest(before),
  after: digest(after)
});
json(project, adoptionFile, adoption);
const base = new Snapshot(commit(project, 'Bind a fixture-only JSON amendment'));
json(project, file, after);
const exact = new Snapshot(commit(project, 'Add the specified context binding'));
after.contexts.Loans.publicEntry = moduleRoot + '/alternate.ts';
json(project, file, after);
const mismatch = new Snapshot(commit(project, 'Vary the public entry of the fixture context'));
function evaluate(b, h, id) {
  const issues = [], problems = [];
  const result = resolvePolicy(b, h, id, issues, problems);
  assert.deepEqual(problems, []);
  return { origin: result.adoption.origin, loans: result.policy.contexts.Loans ?? null, findings: issues.map((r) => r.id) };
}
const original = evaluate(base, base, null);
const permitted = evaluate(base, exact, change);
const varied = evaluate(base, mismatch, change);
const noSelection = evaluate(base, exact, null);
assert.equal(original.loans, null);
assert.deepEqual(original.findings, []);
assert.deepEqual(permitted.findings, []);
assert.equal(permitted.loans.publicEntry, moduleRoot + '/public.ts');
assert.deepEqual(varied.findings, ['GOV-01:' + file]);
assert.deepEqual(noSelection.findings, varied.findings);
assert.equal(varied.loans, null);
assert.throws(() => evaluate(exact, exact, null), /Base does not match adopted origin/);
function nx(b, h) {
  const report = join(temporary, 'nx-' + h + '.json');
  const result = spawnSync(process.execPath, [join(kit, 'profiles/greenfield/delivery/nx/run.mjs'),
    '--project', project, '--base', b, '--head', h, '--report', report], { encoding: 'utf8' });
  assert.ifError(result.error);
  const recorded = read(report);
  assert.equal(result.status, recorded.verdict.exit);
  return { exit: result.status, mismatches: recorded.policyMismatches,
    executed: recorded.tasks.filter((t) => t.status !== 'pending').length };
}
const baselineNx = nx(base.commit, base.commit);
const candidateNx = nx(base.commit, exact.commit);
assert.deepEqual(baselineNx, { exit: 0, mismatches: [], executed: 0 });
assert.deepEqual(candidateNx, { exit: 2, mismatches: [file], executed: 0 });
// Replay one independent pair from the documented style case, then vary only its policy locator.
const application = read(join(fixture, 'app-style.json'));
const harness = read(join(fixture, 'style.json'));
const site = join(fixture, 'app-style.json.site');
const joinStyle = (app) => verifyPair(project, history.base, history.states.style, app, harness, site);
const paired = joinStyle(application);
assert.equal(paired.exit, 0);
assert.throws(() => joinStyle({ ...application, policy: history.origin }), /revision or policy mismatch/);
console.log(JSON.stringify({ kit: git(kit, 'rev-parse', 'HEAD'), version: release.version,
  fixture: history.base, origin: history.origin, base: base.commit, exact: exact.commit, mismatch: mismatch.commit,
  file, pointer: '/contexts/Loans', original, permitted, varied, noSelection,
  candidateAsNewBase: 'Base does not match adopted origin', baselineNx, candidateNx,
  pairedStyle: { base: history.base, head: history.states.style, artifactSha256: paired.artifactSha256,
    exit: paired.exit, alternatePolicy: 'Application and Harness revision or policy mismatch' }
}, null, 2));
