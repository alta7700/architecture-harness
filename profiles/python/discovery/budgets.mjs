import { spawnSync } from 'node:child_process';
import { relative, join } from 'node:path';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';

export const coupling = 'distinct-imported-contexts';
export const complexity = 'max-function-cyclomatic-complexity';

export function measure(dir, graph) {
  const args = ['check','--isolated','--no-cache','--ignore-noqa','--select','C901','--config',
    'lint.mccabe.max-complexity=0','--output-format=json','src'];
  const raw = spawnSync(join(import.meta.dirname, '../grimp/bin/ruff'), args,
    { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH } });
  const contexts = {};
  for (const file of graph.files) {
    const scope = file.match(/^src\/library\/modules\/\w+(?=\/)/)?.[0];
    if (!scope) continue;
    const owner = scope.split('/').at(-1);
    contexts[scope] ??= [...new Set(graph.edges.filter(e =>
      e.owner === owner && e.context && e.context !== owner).map(e => e.context))].sort();
  }
  const result = { args, exit: raw.status, contexts, functions: [], gaps: [] };
  try {
    const rows = JSON.parse(raw.stdout);
    if (raw.status !== (rows.length ? 1 : 0)) throw Error('tool exit');
    for (const r of rows) {
      const match = /^`(.+)` is too complex \((\d+) > 0\)$/.exec(r.message);
      if (r.code !== 'C901' || !match) throw Error('unknown measurement');
      result.functions.push({ path: relative(dir,r.filename), line: r.location.row,
        name: match[1], value: Number(match[2]), message: r.message });
    }
    const keys = fns => fns.map(f => digest([f.path,f.line,f.name])).sort();
    if (digest(keys(result.functions)) !== digest(keys(graph.functions))) throw Error('AST inventory differs');
  } catch (error) {
    result.gaps.push('Incomplete Ruff C901: ' + error.message);
  }
  return result;
}

export function assess(metrics, adopted) {
  const findings = [], gaps = [...metrics.gaps], seen = new Set();
  if (adopted && !adopted.policy.budgets?.length) gaps.push('Missing Python budgets');
  for (const b of adopted?.policy.budgets ?? []) {
    const { scope, metric, threshold, severity } = b;
    const id = 'BUD-01:' + scope + ':' + metric;
    const valid = metric === coupling ? Object.hasOwn(metrics.contexts,scope) : metric === complexity;
    if (!valid || !Number.isSafeInteger(threshold) || threshold < 0 ||
        !['warning','error'].includes(severity) || seen.has(id)) {
      gaps.push('Invalid budget ' + id);
      continue;
    }
    seen.add(id);
    if (severity === 'error' && (!b.decision?.trim() ||
        !adopted.decision.hard?.some(h => h.id === b.decision && h.binding === digest(b)))) {
      gaps.push('Missing hard-budget approval ' + id);
      continue;
    }
    const value = metric === coupling ? metrics.contexts[scope].length :
      Math.max(...metrics.functions.filter(f => f.path.startsWith(scope + '/')).map(f => f.value));
    if (!Number.isFinite(value)) gaps.push('Missing measurement ' + scope);
    else if (value > threshold) findings.push({ rule: 'BUD-01', id, severity, location: scope,
      reason: metric + ' ' + value + ' exceeds ' + threshold });
  }
  return { findings, gaps };
}

// Consume the separately obtained conformance verdict. A warning survives disposition.
export function pendingDispositions(report, reviewer, implementer, review) {
  return report.verdict.warnings.filter(id => !reviewer?.trim() || reviewer === implementer ||
    review?.reviewer !== reviewer || review.reportSha256 !== digest(report) ||
    typeof review.warnings?.[id] !== 'string' || !review.warnings[id].trim());
}
