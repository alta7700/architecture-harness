import { createHash } from 'node:crypto';
import { matchesGlob } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { artifactDigest } from './artifact.mjs';

export function probeIds(c) {
  return [
    'artifact',
    'index',
    'index-back',
    'index-forward',
    'unknown',
    'missing-asset',
    ...c.pages.flatMap((p) =>
      [
        ...(c.session ? ['logged-out/', 'login/'] : []),
        'direct/',
        'reload/',
        'menu/',
        'back/',
        'forward/'
      ].map((prefix) => prefix + p.id)
    )
  ];
}
const codes = {
  pass: ['matched'],
  violation: [
    'document',
    'destination',
    'landmark',
    'active-link',
    'menu',
    'asset-response',
    'document-navigation'
  ],
  gap: [
    'unavailable',
    'build-identity',
    'browser',
    'session',
    'observation',
    'scope',
    'target',
    'artifact',
    'compiler'
  ]
};
export function verdict(rows) {
  return rows.some((r) => r.status === 'gap') ? 2 : rows.some((r) => r.status === 'violation') ? 1 : 0;
}
const staticViolations = [
  'mounted-inventory',
  'page-inventory',
  'link-inventory',
  'index-redirect',
  'html-entry'
];
const staticGaps = [
  'compiler-input',
  'workspace-dependency',
  'unresolved-mounted-router',
  'html-entry',
  'mount-container'
];
const digest = (v) =>
  createHash('sha256')
    .update(
      JSON.stringify(v, (_, x) =>
        x && typeof x === 'object' && !Array.isArray(x)
          ? Object.fromEntries(
              Object.keys(x)
                .sort()
                .map((k) => [k, x[k]])
            )
          : x
      )
    )
    .digest('hex');
export function navigationRequired(c, changes, documentation, full) {
  // Everything outside reviewed documentation may affect the application
  // host or its dependencies. Nx still selects unrelated targets normally.
  return (
    full ||
    changes.some(
      (p) =>
        p === c.host ||
        p.startsWith(c.workspace + '/') ||
        !documentation.some((pattern) => matchesGlob(p, pattern))
    )
  );
}
function compilerEvidence(binding, harness, rows, expected) {
  const facts = harness?.evidence?.navigation;
  const gap = () => rows.push({ id: 'static', status: 'gap', reason: 'compiler' });
  if (
    !facts ||
    facts.version !== 1 ||
    facts.workspace !== binding.workspace ||
    facts.contractSha256 !== binding.contractSha256 ||
    !Array.isArray(facts.violations) ||
    !Array.isArray(facts.gaps)
  ) {
    gap();
    return;
  }
  for (const reason of facts.violations) {
    if (staticViolations.includes(reason)) rows.push({ id: 'static', status: 'violation', reason });
    else gap();
  }
  if (facts.gaps.length) gap();
  const matches = (a, b) => Array.isArray(a) && isDeepStrictEqual(a, b);
  const successful = !facts.violations.length && !facts.gaps.length;
  const expectedExit = facts.gaps.length ? 2 : facts.violations.length ? 1 : 0;
  const scope = harness.required?.filter((r) => r?.check === 'react-admin-navigation');
  const results = harness.adapterResults?.filter((r) => r?.check === 'react-admin-navigation');
  const check = results?.[0];
  if (
    !expected ||
    !facts.gaps.every((c) => staticGaps.includes(c)) ||
    !Number.isSafeInteger(facts.mounted) ||
    !Number.isSafeInteger(facts.routeSets) ||
    !Array.isArray(facts.pages) ||
    typeof facts.dependencyVersion !== 'string' ||
    (successful &&
      (facts.dependencyVersion !== expected.version ||
        !expected.version ||
        facts.mounted !== 1 ||
        facts.routeSets !== 1 ||
        !matches(
          facts.pages,
          binding.contract.pages.map((p) => p.id)
        ))) ||
    scope?.length !== 1 ||
    scope[0].scope !== 'project' ||
    scope[0].rule !== 'EVD-01' ||
    !matches(scope[0].expected, expected.files) ||
    results?.length !== 1 ||
    check.scope !== 'project' ||
    check.evidenceRef !== '#/evidence/navigation' ||
    check.adapter !== 'react-admin-navigation@1' ||
    check.observedInputSha256 !== digest(harness.input) ||
    !matches(check.covered, expected.files) ||
    !matches(check.unresolved, facts.gaps) ||
    check.rawExit !== expectedExit ||
    !matches(
      check.findings?.map((f) => f.reason),
      facts.violations
    )
  )
    gap();
}
export function navigationJoin(
  binding,
  scope,
  taskId,
  application,
  harness,
  artifact,
  expected,
  required = true
) {
  const c = binding.contract,
    receipt = application?.navigation;
  const rows = [],
    gap = (id, reason) => rows.push({ id, status: 'gap', reason });
  compilerEvidence(binding, harness, rows, expected);
  if (!required && !application?.tasks?.some((t) => t.id === taskId) && !artifact && !receipt)
    return { version: 1, scope, probes: rows, exit: verdict(rows) };
  const task = application?.tasks?.filter?.((t) => t.id === taskId);
  if (task?.length !== 1 || !application.uncached || !['passed', 'failed'].includes(task[0]?.status))
    gap('target', 'target');
  if (task?.length === 1 && Number.isInteger(task[0]?.buildExit) && task[0].buildExit !== 0)
    rows.push({ id: 'target', status: 'violation', reason: 'build-failed' });
  let transferred;
  try {
    transferred = artifactDigest(artifact);
  } catch {
    gap('artifact', 'artifact');
  }
  const attributed = receipt?.version === 1 && isDeepStrictEqual(receipt.scope, scope);
  if (!attributed) gap('scope', 'scope');
  else {
    if (!transferred || transferred !== receipt.artifactSha256) gap('artifact', 'build-identity');
    const ids = probeIds(c),
      all = Array.isArray(receipt.probes) ? receipt.probes : [];
    if (all.some((r) => !ids.includes(r?.id))) gap('inventory', 'observation');
    for (const id of ids) {
      const observed = all.filter((r) => r?.id === id);
      if (
        observed.length !== 1 ||
        !Object.hasOwn(codes, observed[0].status) ||
        !codes[observed[0].status].includes(observed[0].reason) ||
        !isDeepStrictEqual(Object.keys(observed[0]).sort(), ['id', 'reason', 'status'])
      )
        gap(id, 'observation');
      else rows.push({ id, status: observed[0].status, reason: observed[0].reason });
    }
    if (
      receipt.exit !== verdict(rows.filter((r) => ids.includes(r.id))) ||
      (task?.length === 1 && task[0].exit !== (receipt.exit || (task[0].buildExit === 0 ? 0 : 1)))
    )
      gap('target', 'target');
  }
  return { version: 1, scope, artifactSha256: transferred, probes: rows, exit: verdict(rows) };
}
