import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const kit = resolve(process.env.KIT_ROOT);
const checker = resolve(process.env.HARNESS_CHECKER);
const version = '8b2ca4977248c678f86e39fa0ea3fda110b203e0';
const fixture = 'profiles/greenfield/test/library-profile/';
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args]);
const atKit = (file) => git(kit, 'show', version + ':' + file);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const release = JSON.parse(atKit('profiles/greenfield/astro/release.json'));
const runnerBytes = readFileSync(join(checker, 'runner.json'));
const tools = join(checker, 'node_modules/architecture-harness-greenfield-tools');
const driver = join(checker, 'node_modules/architecture-harness/dist');
const load = (file) => import(pathToFileURL(file));
const { verifyInstallation } = await load(join(driver, 'driver/installation.js'));
const runner = verifyInstallation(runnerBytes);
assert.equal(runner.producer.revision, release.producer);
const pins = Object.entries(release.archives);
for (const [file, expected] of pins) assert.equal(hash(readFileSync(join(checker, file))), expected);
assert.equal(runner.packageSha256, release.archives['architecture-harness-0.2.1.tgz']);
assert.equal(runner.toolPackageSha256, release.archives['architecture-harness-greenfield-tools-0.2.1.tgz']);
const { Snapshot } = await load(join(driver, 'driver/git.js'));
const { requirements } = await load(join(driver, 'core/public.js'));
const { greenfieldToolchain, projectTransactions } = await load(join(driver, 'driver/greenfield.js'));
const { inspectWriteSites } = await load(join(tools, 'write-sites.mjs'));
const { libraryPolicy } = await import('data:text/javascript;base64,' + atKit(fixture + 'project.mjs').toString('base64'));
const toolchain = greenfieldToolchain(tools);
assert.deepEqual(toolchain, JSON.parse(readFileSync(join(checker, 'toolchain.json'))));
const policy = libraryPolicy(toolchain);
const inventory = JSON.parse(atKit(fixture + 'uow.json'));
const probes = JSON.parse(atKit(fixture + 'transaction-probes.json'));
const binding = JSON.parse(atKit(fixture + 'ownership.json'));
const home = process.cwd();
const scratch = mkdtempSync(join(tmpdir(), 'harness-uow-design-'));
const project = join(scratch, 'library');
try {
  const bundle = join(scratch, 'library.bundle');
  writeFileSync(bundle, atKit('examples/library-history/library.bundle'));
  git(scratch, 'clone', '-q', '--branch', 'application-acceptance', bundle, project);
  process.chdir(project);
  const baseId = git(project, 'rev-parse', 'HEAD').toString().trim();
  assert.equal(baseId, '175dc1d585470acc6736734584fd3f2db0eb201a');
  const base = new Snapshot(baseId);
  const candidateSql = 'db/002-library-labels.sql';
  writeFileSync(candidateSql, 'CREATE TABLE public.library_labels (id integer PRIMARY KEY);\n');
  git(project, 'add', '--', candidateSql);
  const stamp = '2000-01-01T00:00:00Z';
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '-qm', 'Add label schema to the synthetic candidate'], {
    cwd: project, env: { ...process.env, GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp }
  });
  const head = new Snapshot(git(project, 'rev-parse', 'HEAD').toString().trim());
  const rows = requirements(policy, [...head.entries.keys()]);
  const sourceRow = rows.find((row) => row.check === 'transaction-participation');
  const sources = Object.fromEntries(sourceRow.expected.map((path) => [path, head.read(path).toString()]));
  const ownership = await inspectWriteSites(sources, binding);
  assert.deepEqual(ownership.gaps, []);
  const manifests = ['package.json', 'package-lock.json', ...policy.greenfield.workspaces.map((w) => w.manifest)];
  process.env.HARNESS_GREENFIELD_TOOLS = tools;
  function verify(commands, recipes) {
    const inputs = new Map(manifests.map((file) => [file, base.read(file)]));
    inputs.set(policy.greenfield.transactions, Buffer.from(JSON.stringify(commands)));
    inputs.set(policy.greenfield.transactionProbes, Buffer.from(JSON.stringify(recipes)));
    return projectTransactions(head, policy, { baseCommit: baseId, headCommit: head.commit }, rows, inputs, ownership).raw;
  }
  const short = ({ exit, gaps, observed, blocking }) => ({
    exit, gaps, blocking, observations: observed.map(({ mode, before, after }) => [mode, before, after])
  });
  const original = verify(inventory, probes);
  assert.equal(original.exit, 0, JSON.stringify(original.gaps));
  const extra = structuredClone(inventory);
  extra.commands[0].preconditions.push('catalog.books');
  const precondition = verify(extra, probes);
  assert.equal(precondition.exit, 0);
  const success = precondition.observed.find((entry) => entry.mode === 'success');
  const queriedCatalog = success.trace.statements.some((s) => /catalog\.books/i.test(s.sql));
  assert.equal(queriedCatalog, false);
  const secondWriter = structuredClone(inventory);
  secondWriter.commands[0].writes.push('catalog.books');
  const outside = verify(secondWriter, probes);
  assert.equal(outside.exit, 2);
  assert.ok(outside.gaps.some((g) => g.reason === 'Unresolved transaction participant for catalog.books'));
  const withCandidateSchema = { ...probes, schemaFiles: [...probes.schemaFiles, candidateSql] };
  assert.ok(head.entries.has(candidateSql) && !base.entries.has(candidateSql));
  const schemaDiagnostic = 'Missing regular committed file: ' + candidateSql;
  assert.throws(() => verify(inventory, withCandidateSchema), { message: schemaDiagnostic });
  console.log(JSON.stringify({
    kit: version, producer: release.producer, base: baseId, candidate: head.commit,
    node: process.version, postgresImage: original.postgresImage, command: 'Storage.acceptCopy',
    original: short(original), additionalPrecondition: { table: 'catalog.books', queriedCatalog, ...short(precondition) },
    additionalDeclaredWrite: short(outside), candidateSchema: { path: candidateSql, driverError: schemaDiagnostic }
  }, null, 2));
} finally {
  process.chdir(home);
  rmSync(scratch, { recursive: true, force: true });
}
