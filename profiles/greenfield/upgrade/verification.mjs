import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { artifactDigest } from '../delivery/nx/artifact.mjs';
import { digest, fileAt, git, jsonAt, same } from './project.mjs';
import { releases } from './releases.mjs';
import { encode } from './proposal.mjs';
import { measureSchema, portableSchema, portableDatabase } from './schema.mjs';

const script = (name) => fileURLToPath(new URL(name, import.meta.url));
function observed(command, args, env, reportPath, logPath) {
  const run = spawnSync(command, args, { env, maxBuffer: 128 * 1024 * 1024 });
  if (run.error) throw Error('Could not start verification');
  if (reportPath) writeFileSync(reportPath, run.stdout);
  if (logPath) {
    const stages = run.stderr
      .toString()
      .split('\n')
      .filter((line) => /^Harness worker failed during [a-z-]+$/.test(line));
    writeFileSync(logPath, encode({ exit: run.status, stages }), { mode: 0o600 });
  }
  return run.status;
}
export class VerificationError extends Error {
  constructor(stage, exit, diagnostics) {
    super(stage + ' did not pass');
    this.exit = exit === 1 ? 1 : 2;
    this.diagnostics = diagnostics;
  }
}
function requirePass(stage, code, report) {
  if (code !== 0 || report.verdict?.exit !== 0)
    throw new VerificationError(stage, code === report.verdict?.exit ? code : 2, {
      verdict: report.verdict,
      failedTasks: report.tasks?.filter((t) => t.status !== 'passed').map((t) => t.id),
    });
}
export function application(project, base, head, installed, folder, projection, target) {
  mkdirSync(folder, { recursive: true });
  const args = [script('./application.sh'), project, base, head, installed.checker, folder];
  if (projection) {
    const path = join(folder, 'projection.json');
    writeFileSync(path, encode(projection));
    args.push(path, target.kit, releases[target.version].install);
  }
  const exit = observed('bash', args, process.env, undefined, join(folder, 'worker.log'));
  const path = join(folder, 'application.json');
  if (!existsSync(path)) throw Error('Application worker produced no report; inspect its local worker.log');
  const app = JSON.parse(readFileSync(path));
  requirePass('isolated application', exit, app);
  const policy = jsonAt(project, base, '.architecture/nx-tasks.json');
  const tree = git(project, ['rev-parse', head + '^{tree}'])
    .toString()
    .trim();
  same(
    [app.base, app.head, app.policy, app.tree, app.mode, app.uncached],
    [base, head, base, tree, 'full', true],
    'Required full uncached application verification is missing',
  );
  const ids = policy.targets.map((t) => policy.project + ':' + t).sort();
  same(app.tasks.map((t) => t.id).sort(), ids, 'Incomplete Nx task inventory');
  if (app.tasks.some((t) => t.exit !== 0 || t.status !== 'passed'))
    throw Error('Incomplete uncached Nx task results');
  if (projection) same(app.upgradeOrigin, head, 'Missing application projection');
  const site = path + '.site';
  same(app.storefront?.artifactSha256, artifactDigest(site), 'Served storefront artifact differs');
  const first = app.storefront.firstScreen;
  if (
    !first?.browser ||
    !first.hero?.url ||
    first.hero.initiator !== 'img' ||
    !(first.hero.bytes > 0) ||
    !Number.isSafeInteger(first.initialJavaScriptBytes) ||
    first.initialJavaScriptBytes < 0
  )
    throw Error('Missing storefront first-screen observation');
  return { path, site, ids, artifactSha256: app.storefront.artifactSha256 };
}

export async function baseline(project, sha, installed, measuring, adminUrl, folder) {
  mkdirSync(folder, { recursive: true });
  const path = join(folder, 'baseline.json');
  const env = { ...process.env, HARNESS_CHECKER: installed.checker };
  let report;
  await measureSchema(project, sha, measuring, adminUrl, async ({ db }) => {
    const exit = observed(
      process.execPath,
      [
        script('../start/run.mjs'),
        'baseline',
        '--checker',
        installed.checker,
        '--project',
        project,
        '--base',
        sha,
        '--head',
        sha,
      ],
      { ...env, HARNESS_POSTGRES_URL: db },
      path,
    );
    report = JSON.parse(readFileSync(path));
    requirePass('Harness baseline', exit, report);
    same(
      [report.change, report.evidence.lifecycle.stage, report.input.baseCommit, report.input.headCommit],
      [null, 'baseline', sha, sha],
      'Expected a baseline with no feature',
    );
  });
  const app = application(project, sha, sha, installed, join(folder, 'application'));
  const joined = join(folder, 'joined.json');
  const exit = observed(
    process.execPath,
    [script('../astro/join.mjs'), project, sha, sha, app.path, path, app.site, '--upgrade-baseline'],
    env,
    joined,
  );
  if (exit !== 0 || JSON.parse(readFileSync(joined)).exit !== 0)
    throw Error('Independent application/baseline join failed');
  return {
    phase: 'baseline',
    database: report.evidence.database ?? null,
    migrationSha256: report.evidence.schema?.migration?.sha256 ?? null,
    architectureReportSha256: digest(readFileSync(path)),
    applicationReportSha256: digest(readFileSync(app.path)),
    joinedReportSha256: digest(readFileSync(joined)),
    revision: sha,
    policy: report.input.effectivePolicySha256,
    installation: installed.runner,
    targets: app.ids,
    artifactSha256: app.artifactSha256,
    exit: 0,
  };
}

export async function prospective(project, result, candidate, source, target, adminUrl, folder) {
  const { base } = result,
    { origin, proposal } = candidate;
  const paths = git(project, ['diff', '--name-only', '-z', base, origin])
    .toString()
    .split('\0')
    .filter(Boolean);
  const files = git(project, ['ls-tree', '-r', '--name-only', '-z', origin])
    .toString()
    .split('\0')
    .filter(Boolean);
  const policy = jsonAt(project, origin, '.architecture/project.json');
  const { requirements } = await import(
    pathToFileURL(join(target.checker, 'node_modules/architecture-harness/dist/core/public.js'))
  );
  const inventory = requirements(policy, files).find(
    (r) => r.rule === 'OWN-01' && r.check === 'postgres-write-ownership',
  );
  if (!inventory?.expected.length) throw Error('Missing target ownership inventory');
  const contents = (names) =>
    Object.fromEntries(names.map((p) => [p, fileAt(project, origin, p).bytes.toString()]));
  const { checkOwnership } = await import(pathToFileURL(join(target.tools, 'ownership.mjs')));
  let ownership;
  const schema = await measureSchema(project, base, target, adminUrl, async ({ db, ownership: binding }) => {
    same(
      jsonAt(project, origin, policy.greenfield.ownership),
      binding,
      'Prospective ownership settings differ',
    );
    const checked = await checkOwnership(
      contents(inventory.expected),
      binding,
      db,
      contents(Object.keys(binding.migrations)),
    );
    writeFileSync(join(folder, 'prospective-ownership.json'), encode(checked));
    if (checked.exit !== 0)
      throw new VerificationError('Prospective OWN-01', checked.exit, {
        gaps: checked.gaps,
        blocking: checked.blocking,
      });
    same(
      [...checked.covered].sort(),
      [...inventory.expected].sort(),
      'Incomplete prospective ownership coverage',
    );
    ownership = { covered: checked.covered, witnesses: checked.witnesses };
  });
  same(portableSchema(schema), proposal.database, 'Prospective schema differs from proposal');
  const appFolder = join(folder, 'prospective-application');
  const app = application(project, base, origin, source, appFolder, { base, origin, files: paths }, target);
  const independent = JSON.parse(readFileSync(join(appFolder, 'installation-and-schema.json')));
  verifyProspectivePair(independent, {
    base,
    origin,
    installation: target.runner,
    toolchain: target.toolchain,
    database: schema.database,
    migrationSha256: schema.migrationSha256,
  });
  const evidence = {
    phase: 'prospective',
    base,
    origin,
    source: source.runner,
    target: target.runner,
    schema: portableSchema(schema),
    ownership,
    applicationObservation: { ...independent, database: portableDatabase(independent.database) },
    targets: app.ids,
    artifactSha256: app.artifactSha256,
    exit: 0,
  };
  writeFileSync(join(folder, 'prospective.json'), encode(evidence));
  return { evidence, sha256: digest(encode(evidence)) };
}

export function verifyProspectivePair(actual, expected) {
  same(
    { ...actual, database: portableDatabase(actual.database) },
    { ...expected, database: portableDatabase(expected.database) },
    'Application and architecture observations differ on the event, installation, schema or ordered journal',
  );
}
