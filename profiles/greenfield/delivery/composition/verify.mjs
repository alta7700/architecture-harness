import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parseArgs, isDeepStrictEqual } from 'node:util';
import { legacy } from './legacy.mjs';
import { selectBasis } from './baseline.mjs';

const hash = (data) => createHash('sha256').update(data).digest('hex');
const ownFiles = ['verify.mjs', 'legacy.mjs', 'baseline.mjs'];
const pin = {
  version: '1.0.0',
  sha256: hash(
    JSON.stringify(ownFiles.map((name) => [name, hash(readFileSync(new URL(name, import.meta.url)))])),
  ),
};
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const settingsFile = '.architecture/delivery.json';
function check(value, message) {
  if (!value) throw Error(message);
}
function git(cwd, args) {
  return execFileSync('git', ['--no-replace-objects', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
function write(output, report) {
  const bytes = JSON.stringify(report, null, 2) + '\n';
  if (output) writeFileSync(output, bytes);
  else process.stdout.write(bytes);
}
function validateAdoption(base, requestedMode) {
  const adoption = base.json('.architecture/adoption.json');
  const protectedPaths = base.json('.architecture/project.json').greenfield?.protectedInputs;
  check(protectedPaths?.includes(settingsFile), 'Missing protected delivery settings');
  const config = base.json(settingsFile),
    adopted = config.compositionVerifier;
  check(
    config.schemaVersion === 1 &&
      config.taskRunner === 'nx' &&
      ['simple', 'release'].includes(config.releaseMode) &&
      config.releaseMode === requestedMode,
    'Requested mode differs from the trusted delivery settings',
  );
  check(
    adopted?.version === pin.version && adopted.sha256 === pin.sha256,
    'Missing or stale version/content adoption of the composition verifier',
  );
  check(
    /^\.architecture\/[a-zA-Z0-9_-]+\.json$/.test(adopted.qualification) &&
      protectedPaths.includes(adopted.qualification),
    'Missing protected qualification locator',
  );
  const q = base.json(adopted.qualification);
  check(
    q.decision === 'qualified' &&
      q.version === pin.version &&
      q.sha256 === pin.sha256 &&
      q.reviewer?.trim() &&
      q.reviewer !== adoption.maintainer &&
      q.evidence?.trim(),
    'Missing independent qualification of the adopted verifier',
  );
  const origin = new base.constructor(adoption.origin);
  for (const path of [settingsFile, adopted.qualification, '.architecture/project.json']) {
    check(
      base.entries.get(path)?.oid === origin.entries.get(path)?.oid,
      'Settings differ from adopted origin: ' + path,
    );
  }
  return {
    mode: config.releaseMode,
    pin: adopted,
    settingsSha256: hash(base.read(settingsFile)),
    origin: origin.commit,
  };
}

// This release supports complete HTTP schema obligations. Reject arbitrary prose instead of
// pretending that selecting a Markdown heading mechanically verifies its business behavior.
function approvedPromises(api, design, head, id) {
  const root = api.changeDirectory(design, id),
    submitted = api.changeDirectory(head, id);
  const inventory = design.json(root + '/obligations.json'),
    doc = design.json(root + '/contract.json'),
    promises = [];
  check(
    isDeepStrictEqual(inventory, head.json(submitted + '/obligations.json')),
    'Changed integrated obligation inventory: ' + id,
  );
  const headings = new Set(),
    operations = new Set();
  for (const obligation of inventory.obligations) {
    const claims = obligation.selectors.filter((s) =>
      /^contract\.json#\/operations\/[A-Za-z][A-Za-z0-9_]*$/.test(s),
    );
    check(
      claims.length === 1,
      'Unsupported obligation ' + id + '/' + obligation.id + ': requires one approved HTTP operation',
    );
    const name = claims[0].split('/').at(-1);
    check(Object.hasOwn(doc.operations, name), 'Unresolved operation ' + name);
    for (const selector of obligation.selectors) {
      const agreed = api.selected(design, root, selector);
      check(
        isDeepStrictEqual(agreed, api.selected(head, submitted, selector)),
        'Changed combined obligation ' + id + '/' + obligation.id,
      );
      if (selector === claims[0]) continue;
      check(
        /^specs\/[a-z0-9/-]+\/spec\.md#Requirement: [^\r\n]+$/.test(selector),
        'Unsupported obligation selector ' + selector,
      );
      const heading = selector.split('#')[1];
      const expected =
        '### ' +
        heading +
        '\n\nThe service SHALL expose the HTTP guarantees in `' +
        claims[0] +
        '`.\n\n' +
        '#### Scenario: Call the operation\n\n- **WHEN** a caller uses ' +
        name +
        '\n- **THEN** the public operation matches the approved request and response schemas.';
      check(
        agreed === expected,
        'Unsupported semantic obligation ' +
          id +
          '/' +
          obligation.id +
          ': requires an adopted executable witness',
      );
      headings.add(selector);
    }
    operations.add(name);
    promises.push({
      change: id,
      id: obligation.id,
      version: obligation.version,
      name,
      operation: doc.operations[name],
      doc: { ...doc, operations: { [name]: doc.operations[name] } },
    });
  }
  check(
    Object.keys(doc.operations).every((name) => operations.has(name)),
    'Unbound approved HTTP operation for ' + id,
  );
  for (const [path] of head.entries) {
    if (!path.startsWith(submitted + '/specs/') || !path.endsWith('/spec.md')) continue;
    const relative = path.slice(submitted.length + 1),
      text = head.read(path).toString();
    check(
      !/^## (MODIFIED|REMOVED|RENAMED) Requirements\s*$/m.test(text),
      'Unsupported combined requirement operation: ' + relative,
    );
    let remaining = text;
    for (const selector of headings)
      if (selector.startsWith(relative + '#'))
        remaining = remaining.replace(api.selected(head, submitted, selector), '');
    check(
      !/\b(?:SHALL|MUST|REQUIRED)\b/.test(remaining),
      'Unsupported uncovered normative text in ' + relative,
    );
    for (const match of text.matchAll(/^### (Requirement: .+)$/gm))
      check(headings.has(relative + '#' + match[1]), 'Uncovered normative heading: ' + match[1]);
  }
  return promises;
}
function mergeTree(baseline, features) {
  let current = baseline;
  for (const feature of features) {
    const tree = git('.', ['merge-tree', '--write-tree', current, feature.head]).split('\n')[0];
    current = git('.', [
      '-c',
      'user.name=Composition verifier',
      '-c',
      'user.email=verifier@example.invalid',
      'commit-tree',
      tree,
      '-p',
      current,
      '-p',
      feature.head,
      '-m',
      'Reconstruct declared candidate',
    ]);
  }
  return git('.', ['rev-parse', current + '^{tree}']);
}
async function run(v) {
  const project = realpathSync(v.project),
    checker = realpathSync(v.checker);
  const manifest = JSON.parse(readFileSync(resolve(v.manifest), 'utf8'));
  const report = {
    schemaVersion: 1,
    baseline: v.baseline,
    policy: v.policy ?? v.baseline,
    source: v.source,
    mode: manifest.mode,
    features: [],
    eligibleForProduction: false,
    verifier: pin,
    originals: [],
    obligations: [],
    verdict: { exit: 2, blocking: [], incomplete: [] },
  };
  const { blocking, incomplete } = report.verdict;
  const reportFailure = (label, result) => {
    if (result.exit === 1) blocking.push(label + ': ' + result.blocking.join(', '));
    if (result.exit === 2) incomplete.push(label + ': ' + result.incomplete.join(', '));
  };
  const originalDir = process.cwd(),
    sandbox = mkdtempSync(join(tmpdir(), 'harness-composition-'));
  try {
    check(
      manifest.schemaVersion === 1 &&
        manifest.baseline === v.baseline &&
        manifest.source === v.source &&
        (manifest.policy ?? manifest.baseline) === report.policy,
      'Stale candidate manifest or unsupported schema',
    );
    check(
      Array.isArray(manifest.features) &&
        manifest.features.length === new Set(manifest.features.map((f) => f.id)).size,
      'Missing or duplicate feature IDs',
    );
    check(
      manifest.features.every((f) => idPattern.test(f.id)),
      'Invalid change ID',
    );
    const target = new URL(process.env.HARNESS_POSTGRES_URL);
    check(
      ['postgres:', 'postgresql:'].includes(target.protocol) &&
        /^\/[A-Za-z0-9_]+_test$/.test(target.pathname),
      'Select a disposable verification database',
    );
    const objects = git(project, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']);
    git(sandbox, ['init', '--bare', '--quiet']);
    writeFileSync(join(sandbox, 'objects/info/alternates'), objects + '\n');
    process.chdir(sandbox);
    const api = await legacy(checker),
      healthy = new api.Snapshot(v.baseline),
      policy = new api.Snapshot(report.policy),
      source = new api.Snapshot(v.source);
    const base = selectBasis({ api, git, healthy, policy, source, validateAdoption, report, reportFailure });
    if (!manifest.features.length) {
      check(
        source.commit === base.commit,
        'Empty feature list requires the exact admitted initial source or verified policy-only checkpoint',
      );
      report.bootstrap = api.original(base.commit, source.commit, null);
      reportFailure('initial baseline', report.bootstrap.verdict);
    }
    report.tree = source.tree;
    report.settings = validateAdoption(base, manifest.mode);
    const protectedPaths = base.json('.architecture/project.json').greenfield.protectedInputs;
    if (protectedPaths.includes('.architecture/delivery-sources.json')) {
      for (const [path, digest] of Object.entries(base.json('.architecture/delivery-sources.json'))) {
        check(
          hash(base.read(path)) === digest,
          'The trusted delivery source no longer matches adoption: ' + path,
        );
        if (!source.entries.has(path) || base.entries.get(path).oid !== source.entries.get(path).oid)
          blocking.push('Changed protected delivery source: ' + path);
      }
    }
    const combined = api.integrated(base, source);
    report.integrated = combined.report;
    reportFailure('integrated', combined.report.verdict);
    try {
      report.reconstructedTree = mergeTree(base.commit, manifest.features);
      if (report.reconstructedTree !== source.tree)
        blocking.push('Combined tree contains an unaccounted change');
    } catch {
      blocking.push('Declared features cannot be integrated without a reviewed resolution');
    }
    const promises = [];
    // The healthy source can already carry accepted promises outside this feature delta.
    for (const path of base.entries.keys()) {
      const match = /^architecture\/decisions\/([a-z0-9-]+)\/acceptance\.json$/.exec(path);
      if (!match) continue;
      const previous = match[1],
        decisions = 'architecture/decisions/' + previous + '/';
      check(
        !manifest.features.some((f) => f.id === previous),
        'Already accepted feature redeclared as a new input: ' + previous,
      );
      for (const file of ['acceptance.json', 'approval.json', 'verdict.json'])
        check(
          base.entries.get(decisions + file)?.oid === source.entries.get(decisions + file)?.oid,
          'Inherited decision changed: ' + decisions + file,
        );
      const accepted = base.json(path);
      check(
        accepted.role === 'maintainer' && accepted.decision === 'accepted',
        'Unsupported prior acceptance: ' + previous,
      );
      const verdict = new api.Snapshot(accepted.verdict);
      const decision = verdict.json(decisions + 'verdict.json'),
        approval = new api.Snapshot(decision.approval);
      api.ancestor(approval.commit, verdict.commit);
      api.ancestor(verdict.commit, base.commit);
      const design = new api.Snapshot(approval.json(decisions + 'approval.json').designCommit);
      promises.push(...approvedPromises(api, design, source, previous));
    }
    for (const f of manifest.features) {
      try {
        const approval = new api.Snapshot(f.approval),
          impl = new api.Snapshot(f.implementation),
          input = new api.Snapshot(f.head);
        check(
          [f.implementation, f.verdict, f.acceptance, f.archive].includes(f.head),
          'Feature input is not the declared implementation, verdict or acceptance',
        );
        api.ancestor(approval.commit, impl.commit);
        api.ancestor(impl.commit, input.commit);
        api.verifyPin(approval);
        if (
          approval.entries.get('.architecture/adoption.json')?.oid !==
          base.entries.get('.architecture/adoption.json')?.oid
        ) {
          const earlier = approval.json(settingsFile),
            current = base.json(settingsFile);
          validateAdoption(approval, earlier.releaseMode);
          check(
            isDeepStrictEqual({ ...earlier, releaseMode: current.releaseMode }, current),
            'Feature settings changed beyond a delivery mode switch',
          );
          const profile = base.json('.architecture/project.json'),
            green = profile.greenfield;
          for (const file of [
            '.architecture/project.json',
            profile.runnerLock,
            green.ownership,
            green.transactions,
            green.transactionProbes,
            green.contracts,
            'package.json',
            'package-lock.json',
            ...green.workspaces.flatMap((w) => [w.manifest, w.config]),
            ...green.protectedInputs.filter((p) => p !== settingsFile),
          ])
            check(
              approval.entries.get(file)?.oid === base.entries.get(file)?.oid,
              'Feature depends on a different policy input: ' + file,
            );
          for (const field of ['deltas', 'hard', 'exceptions'])
            check(
              isDeepStrictEqual(
                approval.json('.architecture/adoption.json')[field],
                base.json('.architecture/adoption.json')[field],
              ),
              'Feature depends on different governance rules',
            );
        }
        const common = git('.', ['merge-base', base.commit, approval.commit]);
        const admissionFiles = git('.', ['diff', '--name-only', '-z', common, approval.commit])
          .split('\0')
          .filter(Boolean);
        const featureDocs = (path) =>
          path.startsWith('openspec/changes/' + f.id + '/') ||
          path.startsWith('architecture/decisions/' + f.id + '/');
        check(
          admissionFiles.every(
            (path) =>
              featureDocs(path) ||
              (path === 'openspec/config.yaml' &&
                (!base.entries.has(path) || base.entries.get(path).oid === approval.entries.get(path)?.oid)),
          ),
          'Undeclared inputs preceded feature admission; review the integration',
        );
        const original = api.original(f.approval, f.implementation, f.id);
        const row = { id: f.id, check: original };
        report.originals.push(row);
        reportFailure(f.id + ' original', original.verdict);
        const dir = 'architecture/decisions/' + f.id + '/';
        const decision = approval.json(dir + 'approval.json');
        check(
          api.lastChange(approval, dir + 'approval.json').commit === approval.commit,
          'Expected the exact feature approval checkpoint',
        );
        const feature = {
          id: f.id,
          revision: impl.commit,
          approval: approval.commit,
          head: input.commit,
          design: decision.designCommit,
          verdict: null,
          acceptance: null,
          archive: null,
          includedAcceptance: false,
        };
        report.features.push(feature);
        if (f.verdict) {
          const reviewed = new api.Snapshot(f.verdict);
          api.ancestor(impl.commit, reviewed.commit);
          const reviewedDelta = git('.', ['diff', '--name-only', '-z', impl.commit, reviewed.commit])
            .split('\0')
            .filter(Boolean);
          check(reviewedDelta.every(featureDocs), 'Unrelated input was added with the conformance receipt');
          const actual = reviewed.json(dir + 'verdict.json');
          check(
            api.lastChange(reviewed, dir + 'verdict.json').commit === reviewed.commit &&
              actual.implementation === impl.commit &&
              actual.approval === approval.commit,
            'Stale conformance verdict',
          );
          const readiness = api.original(f.approval, f.verdict, f.id, 'accept-readiness');
          row.readiness = readiness;
          reportFailure(f.id + ' conformance', readiness.verdict);
          feature.verdict = f.verdict;
        }
        if (f.acceptance) {
          check(f.verdict, 'Acceptance requires a conformance verdict');
          const receipt = new api.Snapshot(f.acceptance);
          api.ancestor(f.verdict, receipt.commit);
          const accepted = receipt.json(dir + 'acceptance.json');
          check(
            receipt.commit !== f.verdict &&
              api.lastChange(receipt, dir + 'acceptance.json').commit === receipt.commit &&
              accepted.role === 'maintainer' &&
              accepted.decision === 'accepted' &&
              accepted.verdict === f.verdict,
            'Stale or missing acceptance',
          );
          // A receipt cannot smuggle application or unrelated content after the reviewed feature.
          const names = git('.', ['diff', '--name-only', '-z', f.verdict, f.acceptance])
            .split('\0')
            .filter(Boolean);
          check(
            names.length === 1 && names[0] === dir + 'acceptance.json',
            'Unreviewed delta accompanies feature acceptance',
          );
          feature.acceptance = receipt.commit;
          feature.includedAcceptance =
            receipt.entries.get(dir + 'acceptance.json')?.oid ===
            source.entries.get(dir + 'acceptance.json')?.oid;
        }
        const design = new api.Snapshot(decision.designCommit);
        if (f.archive) {
          check(
            f.acceptance && f.head === f.archive,
            'An archived input requires an included acceptance and its exact tip',
          );
          api.ancestor(f.acceptance, f.archive);
          const archived = api.changeDirectory(input, f.id),
            active = 'openspec/changes/' + f.id;
          check(archived.startsWith('openspec/changes/archive/'), 'Expected a native archive for ' + f.id);
          const locator = input.json(archived + '/model-sync.json');
          const caps = [...design.entries.keys()]
            .filter((p) => p.startsWith(active + '/specs/') && p.endsWith('/spec.md'))
            .map((p) => 'openspec/' + p.slice(active.length + 1));
          const delta = git('.', ['diff', '--no-renames', '--name-only', '-z', f.acceptance, f.archive])
            .split('\0')
            .filter(Boolean);
          check(
            delta.every(
              (path) =>
                path.startsWith(active + '/') ||
                path.startsWith(archived + '/') ||
                caps.includes(path) ||
                path === locator.model?.path ||
                path.startsWith(dir),
            ),
            'Unrelated changes accompany the archived feature',
          );
          const archive = api.original(f.approval, f.archive, f.id, 'archive');
          row.archive = archive;
          reportFailure(f.id + ' archive', archive.verdict);
          feature.archive = f.archive;
        }
        promises.push(...approvedPromises(api, design, source, f.id));
      } catch (error) {
        incomplete.push(f.id + ': ' + error.message);
      }
    }
    const observation = combined.report.evidence.contracts?.observed;
    const bytes = source.read(combined.contractBinding.schema);
    check(observation?.documentSha256 === hash(bytes), 'Combined OpenAPI has no matching isolated rendering');
    const document = JSON.parse(bytes),
      inventory = observation.inventory;
    for (const p of promises) {
      const key = p.operation.method + ' ' + p.operation.path,
        tag = p.change + '/' + p.id + '@' + p.version;
      const matching = inventory.routes.filter((route) => route.key === key);
      if (matching.length !== 1)
        blocking.push(tag + ': expected one live registration for ' + key + ', observed ' + matching.length);
      const failures = api.compare(document, { openapi: '3.1.0', paths: {} }, p.doc, {
        routes: inventory.routes,
        gaps: [],
      });
      for (const row of failures.blocking) blocking.push(tag + ': ' + row.location + ' ' + row.reason);
      for (const row of failures.gaps) incomplete.push(tag + ': ' + row.location + ' ' + row.reason);
      report.obligations.push({ change: p.change, id: p.id, version: p.version, operation: p.name, key });
    }
    const ids = new Map();
    for (const [path, methods] of Object.entries(document.paths))
      for (const [method, op] of Object.entries(methods)) {
        if (!op.operationId) continue;
        if (ids.has(op.operationId))
          blocking.push(
            'Duplicate public operation ID ' +
              op.operationId +
              ' at ' +
              ids.get(op.operationId) +
              ' and ' +
              method +
              ' ' +
              path,
          );
        ids.set(op.operationId, method + ' ' + path);
      }
  } catch (error) {
    incomplete.push(error.message);
  } finally {
    process.chdir(originalDir);
    rmSync(sandbox, { recursive: true, force: true });
  }
  report.verdict.exit = incomplete.length ? 2 : blocking.length ? 1 : 0;
  report.verdict.status = ['pass', 'violation', 'incomplete'][report.verdict.exit];
  report.eligibleForProduction =
    report.verdict.exit === 0 &&
    report.features.length === manifest.features?.length &&
    report.features.every(
      (f) => !!f.acceptance && f.includedAcceptance && (f.head === f.acceptance || f.head === f.archive),
    );
  return report;
}
let output;
try {
  const { values: v } = parseArgs({
    options: {
      pin: { type: 'boolean' },
      project: { type: 'string' },
      checker: { type: 'string' },
      baseline: { type: 'string' },
      policy: { type: 'string' },
      source: { type: 'string' },
      manifest: { type: 'string' },
      output: { type: 'string' },
    },
  });
  output = v.output;
  if (v.pin) write(output, pin);
  else {
    const report = await run(v);
    write(output, report);
    process.exitCode = report.verdict.exit;
  }
} catch (error) {
  write(output, {
    schemaVersion: 1,
    eligibleForProduction: false,
    verdict: { exit: 2, status: 'incomplete', blocking: [], incomplete: [error.message] },
  });
  process.exitCode = 2;
}
