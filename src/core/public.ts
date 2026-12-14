export type { NavigationContract, NavigationDocument } from './navigation.js';
import { createHash } from 'node:crypto';

export const profile = 'graph-budget-slice@0.1.0';
export const greenfieldProfile = 'greenfield-typescript@0.1.0';
export const storefrontProfile = 'greenfield-astro@0.1.0';
export function isGreenfield(name: string | undefined) {
  return name === greenfieldProfile || name === storefrontProfile;
}
export const graph = 'module-graph';
export const budgets = 'module-budgets';
export const policyFile = '.architecture/project.json';

export const adoptionFile = '.architecture/adoption.json';
export const protectedFiles = [policyFile, 'tsconfig.json', 'package.json'];

export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]])
        )
      : item
  );
}
export function digest(value: unknown) {
  return createHash('sha256').update(canonical(value)).digest('hex');
}
export function inside(file: string, root: string) {
  return file === root || file.startsWith(root + '/');
}
export function safePath(path: string) {
  return (
    typeof path === 'string' &&
    path
      .split('/')
      .every(
        (part) =>
          !!part &&
          part !== '.' &&
          part !== '..' &&
          !part.startsWith('-') &&
          !part.includes('\\') &&
          !part.includes(':') &&
          !/[\x00-\x1f]/.test(part)
      )
  );
}
export type Role = 'business' | 'assembly' | 'entry' | 'component';
export interface Context {
  root: string;
  publicEntry: string;
  publicEntries?: string[];
  role: Role;
}
export interface Budget {
  scope: string;
  metric: 'distinct-imported-contexts' | 'max-function-cyclomatic-complexity';
  threshold: number;
  severity: 'warning' | 'error';
  decision?: string;
}
export interface Policy {
  runnerLock: string;
  schemaVersion: number;
  profile: string;
  roots: string[];
  contexts: Record<string, Context>;
  permittedContextEdges: [string, string][];
  required: Record<string, string[]>;
  budgets: Budget[];
  layers: Record<string, { roots: string[]; permits: string[] }>;
  greenfield?: {
    workspaces: { role: 'backend' | 'react' | 'astro'; root: string; manifest: string; config: string }[];
    assets: string[];
    generatedRoot?: string;
    navigation?: import('./navigation.js').NavigationContract;
    ownership: string;
    contracts: string;
    transactions: string;
    transactionProbes: string;
    toolchain: { contentSha256: string; lockSha256: string };
    protectedInputs: string[];
  };
}
export interface Input {
  baseCommit: string;
  headCommit: string;
  baseTree: string;
  headTree: string;
  effectivePolicySha256: string;
  lockBlob: string;
  profile: string;
}
export interface Required {
  check: string;
  rule: string;
  scope: string;
  expected: string[];
}
export function requirements(policy: Policy, paths: string[]): Required[] {
  const site =
    policy.profile === storefrontProfile
      ? policy.greenfield?.workspaces.find((w) => w.role === 'astro')
      : undefined;
  const backend = site && policy.greenfield?.workspaces.find((w) => w.role === 'backend');
  const generated = site && policy.greenfield?.generatedRoot;
  const files = paths
    .filter(
      (f) =>
        policy.roots.some((root) => inside(f, root)) &&
        (/\.[cm]?[jt]sx?$/.test(f) || (site && inside(f, site.root) && f.endsWith('.astro')))
    )
    .sort();
  const authored = generated ? files.filter((f) => !inside(f, generated)) : files;
  const rows: Required[] = [];
  for (const [rule, checks] of Object.entries(policy.required))
    for (const check of checks) {
      const scopes =
        check === budgets ? [...new Set(policy.budgets.map((b) => b.scope))].sort() : ['project'];
      for (const scope of scopes)
        rows.push({
          check,
          rule,
          scope,
          expected:
            check === 'react-admin-navigation'
              ? paths.filter(f => inside(f, policy.greenfield!.workspaces.find(w => w.role === 'react')!.root) && /\.[cm]?[jt]sx?$/.test(f)).sort()
              : check === budgets
              ? authored.filter((f) => inside(f, scope))
              : backend && ['postgres-write-ownership', 'transaction-participation'].includes(check)
                ? files.filter((f) => inside(f, backend.root))
                : check === graph
                  ? authored
                  : files
        });
    }
  return rows;
}
export interface Finding {
  id: string;
  rule: string;
  severity: 'error' | 'warning';
  location: string;
  target?: string;
  reason: string;
  exception?: string;
}
export interface Result {
  schemaVersion: number;
  check: string;
  scope: string;
  observedInputSha256: string;
  adapter: string;
  tool: string;
  command: string[];
  rawExit: number;
  reporter: string;
  evidenceRef: string;
  covered: string[];
  unresolved: string[];
  findings: Finding[];
}
export function finish(
  change: string | null,
  input: Input | null,
  required: Required[],
  results: Result[],
  evidence: Record<string, unknown>,
  policyFindings: Finding[],
  problems: string[],
  exceptions: ReadonlyMap<string, string> = new Map()
) {
  const incomplete = new Set(problems);
  const findings = [...policyFindings];
  const requiredKeys = required.map((r) => JSON.stringify([r.check, r.scope]));
  if (new Set(requiredKeys).size !== requiredKeys.length) incomplete.add('Duplicate required scope');
  if (!input || !required.length) incomplete.add('Required verification inputs are unavailable');
  const matched = new Set<string>();
  for (const result of results) {
    const row = required.find((r) => r.check === result?.check && r.scope === result?.scope);
    const key = row && JSON.stringify([row.check, row.scope]);
    if (
      !row ||
      !key ||
      matched.has(key) ||
      result.schemaVersion !== 1 ||
      result.observedInputSha256 !== digest(input) ||
      !Array.isArray(result.covered) ||
      !Array.isArray(result.unresolved) ||
      !result.unresolved.every((x) => typeof x === 'string') ||
      !Array.isArray(result.findings) ||
      !result.findings.every(
        (x) =>
          x &&
          x.rule === row.rule &&
          [x.id, x.location, x.reason].every((v) => typeof v === 'string' && v.length) &&
          ['warning', 'error'].includes(x.severity)
      ) ||
      typeof result.adapter !== 'string' ||
      !result.adapter ||
      typeof result.tool !== 'string' ||
      !result.tool ||
      result.reporter !== 'json' ||
      !Array.isArray(result.command) ||
      !result.command.length ||
      !result.command.every((s) => typeof s === 'string' && s.length) ||
      typeof result.evidenceRef !== 'string' ||
      !result.evidenceRef.startsWith('#/evidence/') ||
      !Object.hasOwn(evidence, result.evidenceRef.slice(11)) ||
      !Number.isInteger(result.rawExit)
    ) {
      incomplete.add('Invalid, duplicate or stale adapter evidence for ' + (key ?? 'unexpected check'));
      continue;
    }
    matched.add(key);
    const reportsVerdict =
      isGreenfield(input?.profile) &&
      ['postgres-write-ownership', 'public-contracts', 'transaction-participation', 'lifecycle', 'react-admin-navigation'].includes(
        row.check
      );
    const expectedExit = result.unresolved.length
      ? 2
      : result.findings.some((f) => f.severity === 'error')
        ? 1
        : 0;
    if (result.rawExit !== (reportsVerdict ? expectedExit : 0))
      incomplete.add('Analyzer exited ' + result.rawExit + ' for ' + key);
    if (!row.expected.length || canonical([...result.covered].sort()) !== canonical([...row.expected].sort()))
      incomplete.add('Coverage mismatch: ' + key);
    result.unresolved.forEach((x) => incomplete.add(x));
    for (const f of result.findings) {
      if (
        f.exception &&
        (row.check !== budgets || row.rule !== 'BUD-01' || exceptions.get(f.id) !== f.exception)
      ) {
        incomplete.add('Unverified exception: ' + f.id);
        findings.push({ ...f, exception: undefined });
      } else findings.push(f);
    }
  }
  for (const r of required)
    if (!matched.has(JSON.stringify([r.check, r.scope])))
      incomplete.add('Missing result: ' + r.check + ' ' + r.scope);
  const ids = (severity: string) =>
    [...new Set(findings.filter((f) => f.severity === severity && !f.exception).map((f) => f.id))].sort();
  const blocking = ids('error'),
    warnings = ids('warning');
  const exit = incomplete.size ? 2 : blocking.length ? 1 : 0;
  return {
    schemaVersion: 1,
    change,
    input,
    required,
    adapterResults: results,
    evidence,
    policyFindings,
    verdict: {
      exit,
      status: ['pass', 'violation', 'incomplete'][exit],
      blocking,
      warnings,
      incomplete: [...incomplete].sort()
    }
  };
}
