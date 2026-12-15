import { digest, inside, safePath, storefrontProfile } from '../core/public.js';
import type { Input, Required, Result, finish } from '../core/public.js';
import { comparePartialProofs, compareTransactionEvidence } from './reviewed-transactions.js';
import { Snapshot } from './git.js';
import { ancestor, changeDirectory, lastChange, selected } from './obligations.js';

type Report = ReturnType<typeof finish>;
type Lifecycle = { stage: string; blockers: string[]; gaps: string[] };

export function lifecycleResult(row: Required, input: Input, raw: Lifecycle) {
  const result: Result = {
    schemaVersion: 1,
    check: row.check,
    scope: row.scope,
    observedInputSha256: digest(input),
    adapter: 'greenfield-approval@0.1.0',
    tool: 'Git',
    command: ['verify-obligations', raw.stage],
    rawExit: raw.gaps.length ? 2 : raw.blockers.length ? 1 : 0,
    reporter: 'json',
    evidenceRef: '#/evidence/lifecycle',
    covered: row.expected,
    unresolved: raw.gaps,
    findings: raw.blockers.map((reason) => ({
      id: 'APR-01:' + reason,
      rule: row.rule,
      severity: 'error',
      location: 'architecture/decisions',
      reason
    }))
  };
  return { result, raw };
}

function portableDiagnostic(stdout: string) {
  let diagnostic;
  try {
    diagnostic = JSON.parse(stdout);
  } catch {
    throw Error('Invalid dependency-cruiser JSON');
  }
  if (!Array.isArray(diagnostic?.modules)) throw Error('Missing dependency-cruiser modules');
  if (diagnostic.summary?.environment?.osVersionFound)
    diagnostic.summary.environment.osVersionFound = '<host operating system>';
  return JSON.stringify(diagnostic);
}

function normalizeWorkspace(entry: unknown, storefront: boolean) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Error('Expected a workspace');
  const workspace = entry as Record<string, unknown>;
  const { config, files, stdout, stderr } = workspace;
  if (typeof config !== 'string' || !safePath(config)) throw Error('Invalid workspace config path');
  const count = Object.keys(workspace).length;
  if (storefront && count === 2 && Array.isArray(files)) {
    if (!files.every(safePath)) throw Error('Invalid Astro file path');
    return;
  }
  if (count !== 3 || typeof stdout !== 'string' || typeof stderr !== 'string')
    throw Error('Unknown or ambiguous workspace evidence');
  workspace.stdout = portableDiagnostic(stdout);
}

export function portableReport(report: Report): Report {
  const copy = structuredClone(report);
  const ownership = copy.evidence.ownership as { catalog?: { database: string } } | undefined;
  if (ownership?.catalog) ownership.catalog.database = '<disposable database>';
  const graph = copy.evidence.graph as { native?: unknown } | undefined;
  if (Array.isArray(graph?.native))
    for (const [index, workspace] of graph.native.entries()) {
      try {
        normalizeWorkspace(workspace, copy.input?.profile === storefrontProfile);
      } catch (error) {
        throw Error(`graph.native[${index}]: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  return copy;
}

function reportIdentity(report: Report) {
  const approval = report.evidence.lifecycle as {
    checkpoint: string;
    inventorySha256: string;
    checked: unknown;
  };
  // Receipts, archive relocation and model sync produce new Git commits.
  // Compare the entire adapter scope and findings independently of that locator.
  return {
    change: report.change,
    required: report.required,
    verdict: report.verdict,
    input: report.input && {
      baseCommit: report.input.baseCommit,
      baseTree: report.input.baseTree,
      profile: report.input.profile,
      policy: report.input.effectivePolicySha256,
      lock: report.input.lockBlob
    },
    checks: report.adapterResults.map(({ observedInputSha256, command, ...result }) => ({
      ...result,
      command: result.check === 'lifecycle' ? ['verify-obligations'] : command
    })),
    policyFindings: report.policyFindings,
    observations: Object.fromEntries(
      Object.entries(report.evidence).filter(
        ([name]) => !['revisions', 'lifecycle', 'conformance'].includes(name)
      )
    ),
    approval: [approval.checkpoint, approval.inventorySha256, approval.checked]
  };
}

export function compareReports(
  base: Snapshot, leftHead: Snapshot, rightHead: Snapshot, change: string | null,
  left: Report, right: Report, baseline: boolean
) {
  const diagnostics = { blockers: [] as string[], gaps: [] as string[] };
  const reviewed = portableReport(left), submitted = portableReport(right);
  const a = compareTransactionEvidence(base, leftHead, change, reviewed, diagnostics);
  const b = compareTransactionEvidence(base, rightHead, change, submitted, diagnostics);
  comparePartialProofs(a, b, reviewed, submitted, diagnostics);
  if (digest(baseline ? reviewed : reportIdentity(reviewed)) !== digest(baseline ? submitted : reportIdentity(submitted)))
    diagnostics.blockers.push(baseline ? 'Independent next-baseline replay differs' :
      'Reviewed mechanical evidence differs from the submitted inputs or result');
  return { ...diagnostics, scopedTransactions: a.size > 0 || b.size > 0,
    persistedReceipts: [...a.values(), ...b.values()].some((p) => p.version === 3) };
}

function earlier(before: Snapshot, after: Snapshot) {
  if (before.commit === after.commit) throw Error('Expected separate commits for lifecycle decisions');
  ancestor(before.commit, after.commit);
}

function canonicalSpecs(head: Snapshot, dir: string) {
  if (!dir.startsWith('openspec/changes/archive/')) return;
  for (const path of head.entries.keys()) {
    if (!path.startsWith(dir + '/specs/') || !path.endsWith('/spec.md')) continue;
    const relative = path.slice(dir.length + 1),
      delta = head.read(path).toString();
    if (/^## (?:REMOVED|RENAMED) Requirements\s*$/m.test(delta))
      throw Error('Unsupported archived requirement operation: ' + relative);
    const names = [...delta.matchAll(/^### (Requirement: .+?)\s*$/gm)].map((m) => m[1]);
    if (!names.length) throw Error('Missing archived requirements: ' + relative);
    for (const name of names) {
      const selector = relative + '#' + name;
      if (selected(head, dir, selector) !== selected(head, 'openspec', selector))
        throw Error('Canonical specification does not contain the accepted requirement: ' + name);
    }
  }
}

export function reviewEvidence(
  base: Snapshot,
  head: Snapshot,
  change: string,
  current: Report,
  roots: string[],
  archive: boolean
) {
  const blockers: string[] = [],
    gaps: string[] = [];
  const decisions = 'architecture/decisions/' + change + '/';
  const receipts: Record<string, string> = {};
  try {
    const verdictPath = decisions + 'verdict.json';
    const reviewed = lastChange(head, verdictPath),
      verdict = reviewed.json(verdictPath);
    const recorded = new Snapshot(verdict.evidence),
      implementation = new Snapshot(verdict.implementation);
    const approval = lastChange(base, decisions + 'approval.json');
    earlier(approval, implementation);
    earlier(implementation, recorded);
    earlier(recorded, reviewed);
    ancestor(reviewed.commit, head.commit);
    const reportPath = decisions + 'evidence.json',
      report: Report = recorded.json(reportPath);
    Object.assign(receipts, {
      implementation: implementation.commit,
      evidence: recorded.commit,
      review: reviewed.commit
    });
    if (
      verdict.role !== 'independent conformance reviewer' ||
      verdict.verdict !== 'conforms' ||
      verdict.approval !== approval.commit
    )
      blockers.push('Missing favorable conformance review of this approved change');
    if (
      digest(report) !== verdict.reportSha256 ||
      report.verdict.exit !== 0 ||
      report.input?.headCommit !== implementation.commit ||
      report.input.headTree !== implementation.tree ||
      report.input.baseCommit !== base.commit
    )
      blockers.push('Reviewed mechanical evidence differs from the submitted inputs or result');
    const comparison = compareReports(base, implementation, head, change, report, current, false);
    blockers.push(...comparison.blockers);
    gaps.push(...comparison.gaps);
    for (const id of report.verdict.warnings)
      if (typeof verdict.warnings?.[id] !== 'string' || !verdict.warnings[id].trim())
        blockers.push('Missing independent warning disposition: ' + id);
    const paths = new Set([...implementation.entries.keys(), ...head.entries.keys()]);
    const dir = changeDirectory(head, change);
    for (const p of paths) {
      if (roots.some((r) => inside(p, r)) || !['architecture', 'openspec'].some((r) => inside(p, r))) {
        if (
          implementation.entries.get(p)?.oid !== head.entries.get(p)?.oid ||
          implementation.entries.get(p)?.mode !== head.entries.get(p)?.mode
        )
          blockers.push('Stale reviewed implementation: ' + p);
      }
    }
    if (archive) {
      const path = decisions + 'acceptance.json',
        accepted = lastChange(head, path),
        acceptance = accepted.json(path);
      earlier(reviewed, accepted);
      if (
        acceptance.role !== 'maintainer' ||
        acceptance.decision !== 'accepted' ||
        acceptance.verdict !== reviewed.commit
      )
        blockers.push('Missing maintainer acceptance of the conformance verdict');
      const locator = head.json(dir + '/model-sync.json');
      if (
        locator.change !== change ||
        !safePath(locator.model?.path) ||
        !inside(locator.model.path, 'architecture')
      )
        throw Error('Invalid synced model locator');
      const sync = new Snapshot(locator.model.commit);
      earlier(accepted, sync);
      ancestor(sync.commit, head.commit);
      const model = sync.json(locator.model.path);
      const submitted = head.json(locator.model.path);
      if (digest(model) !== digest(submitted))
        blockers.push('The submitted project model differs from its accepted sync locator');
      if (
        !model.reason?.trim() ||
        model.approval !== approval.commit ||
        model.verdict !== reviewed.commit ||
        model.acceptance !== accepted.commit
      )
        blockers.push('Synced model does not resolve its accepted decisions and reason');
      // The independent reviewer records the exact business values to synchronize.
      if (!Array.isArray(verdict.modelValues) || !verdict.modelValues.length)
        throw Error('Missing reviewed model values');
      for (const requirement of verdict.modelValues) {
        if (!requirement.pointer?.startsWith('/') || !Object.hasOwn(requirement, 'value'))
          throw Error('Invalid reviewed model expectation');
        let value: unknown = model;
        for (const key of requirement.pointer
          .slice(1)
          .split('/')
          .map((k: string) => k.replaceAll('~1', '/').replaceAll('~0', '~'))) {
          if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) {
            value = undefined;
            break;
          }
          value = (value as Record<string, unknown>)[key];
        }
        if (value === undefined || digest(value) !== digest(requirement.value))
          blockers.push('Synced model does not contain accepted value at ' + requirement.pointer);
      }
      receipts.acceptance = accepted.commit;
      receipts.model = sync.commit + ':' + locator.model.path;
      canonicalSpecs(head, dir);
    }
  } catch (e) {
    gaps.push(e instanceof Error ? e.message : String(e));
  }
  return { receipts, blockers, gaps };
}
