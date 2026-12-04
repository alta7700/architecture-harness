// Access the adopted distribution from the verifier installation, never from a candidate checkout.
import { realpathSync, readFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';

export async function legacy(checker) {
  const installation = join(checker, 'node_modules/architecture-harness');
  const toolRoot = join(checker, 'node_modules/architecture-harness-greenfield-tools');
  const load = (path) => import(pathToFileURL(path));
  const module = (name) => load(join(installation, 'dist', name + '.js'));
  const [core, profile, policy, git, obligations, greenfield, distribution, contracts] = await Promise.all([
    module('core/public'),
    module('profile/public'),
    module('driver/policy'),
    module('driver/git'),
    module('driver/obligations'),
    module('driver/greenfield'),
    module('driver/installation'),
    load(join(toolRoot, 'contracts.mjs')),
  ]);
  const release = JSON.parse(readFileSync(join(checker, 'runner.json')));
  if (
    release.producer?.revision !== '7cf05a25588643a894a562ae9a52cb348cf24f7f' ||
    release.packageSha256 !== '74920ab013efd746f7c22e5cd2b248d0da5e127f87a3c616fa1b8bad44d3d7d9' ||
    release.toolPackageSha256 !== '1cbecb5bf9583f2294f47555968b5994efa63db0afaae914979d6bdaffba8fdc' ||
    release.installedSha256 !== distribution.installedRunner()
  )
    throw Error('Unsupported or stale installed checker');
  process.env.HARNESS_GREENFIELD_TOOLS = toolRoot;
  function verifyPin(snapshot) {
    if (!isDeepStrictEqual(snapshot.json('.architecture/runner.json'), release))
      throw Error('Adopted project release differs from the checker');
    if (
      !isDeepStrictEqual(
        snapshot.json('.architecture/project.json').greenfield?.toolchain,
        greenfield.greenfieldToolchain(toolRoot),
      )
    )
      throw Error('The adopted analyzer installation differs from its pin');
  }
  function original(base, head, id, gate) {
    const cmd = gate ? ['gate', gate] : ['check'];
    const args = [
      ...cmd,
      '--base',
      base,
      '--head',
      head,
      ...(id ? ['--change', id] : []),
      '--format',
      'json',
    ];
    const cli = spawnSync(process.execPath, [join(installation, 'dist/driver/cli.js'), ...args], {
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
    });
    if (cli.error) throw cli.error;
    const report = JSON.parse(cli.stdout);
    if (
      cli.status !== report.verdict?.exit ||
      ![0, 1, 2].includes(cli.status) ||
      report.input?.baseCommit !== base ||
      report.input?.headCommit !== head ||
      report.change !== id
    )
      throw Error('Incomplete original-pair verification for ' + id);
    return report;
  }
  function integrated(base, head) {
    const findings = [],
      problems = [],
      results = [],
      evidence = {};
    const effective = policy.resolvePolicy(base, head, null, findings, problems);
    const p = effective.policy;
    const input = {
      baseCommit: base.commit,
      headCommit: head.commit,
      baseTree: base.tree,
      headTree: head.tree,
      effectivePolicySha256: effective.policyHash,
      lockBlob: effective.lockBlob,
      profile: p.profile,
    };
    const all = core.requirements(p, [...head.entries.keys()]);
    const required = all.filter((row) => row.check !== 'lifecycle');
    if (all.length === required.length || p.profile !== core.greenfieldProfile)
      throw Error('Missing adopted greenfield lifecycle');
    function record(key, fn) {
      try {
        const { result, raw } = fn();
        results.push(result);
        evidence[key] = raw;
      } catch (error) {
        problems.push(key + ': ' + error.message);
      }
    }
    record('ownership', () => greenfield.projectOwnership(head, p, input, required, effective.overrides));
    record('contracts', () =>
      greenfield.projectContracts(base, head, p, input, required, effective.overrides, {}),
    );
    record('transactions', () =>
      greenfield.projectTransactions(head, p, input, required, effective.overrides, evidence.ownership),
    );
    const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'harness-integrated-')));
    try {
      const dir = join(scratch, 'snapshot');
      mkdirSync(dir);
      head.materialize(dir, effective.overrides, problems, p.roots, p.greenfield.assets);
      const manifests = new Set(p.greenfield.workspaces.map((w) => w.manifest));
      for (const path of head.entries.keys()) {
        if (
          path.includes('/') &&
          path.endsWith('/package.json') &&
          !manifests.has(path) &&
          p.roots.some((root) => path.startsWith(root + '/') || root.startsWith(path.slice(0, -12) + '/'))
        )
          problems.push('Unsupported nested resolver manifest: ' + path);
      }
      const analysis = profile.analyze(dir, scratch, input, p, required, effective.exception);
      results.push(...analysis.results);
      Object.assign(evidence, analysis.evidence);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
    const exceptions = new Map();
    for (const budget of p.budgets) {
      const id = effective.exception(budget);
      if (id) exceptions.set('BUD-01:' + budget.scope + ':' + budget.metric, id);
    }
    const report = core.finish(null, input, required, results, evidence, findings, problems, exceptions);
    return {
      report,
      policy: p,
      contractBinding: JSON.parse(effective.overrides.get(p.greenfield.contracts)),
    };
  }
  function samePolicy(previous, current) {
    const findings = [],
      problems = [];
    policy.resolvePolicy(previous, current, null, findings, problems);
    if (findings.length || problems.length)
      throw Error('Previous policy no longer matches the healthy source');
  }
  return {
    ...git,
    ...obligations,
    verifyPin,
    samePolicy,
    original,
    integrated,
    compare: contracts.compareContracts,
    digest: core.digest,
  };
}
