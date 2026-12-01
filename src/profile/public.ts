import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { budgets, digest, graph, inside } from '../core/public.js';
import type { Budget, Finding, Input, Policy, Required, Result } from '../core/public.js';
import { boundaries } from './boundaries.js';
import { complexity, cruise } from './native.js';
import { inspectSources } from './source.js';

export function requirements(policy: Policy, paths: string[]): Required[] {
  const files = paths
    .filter((f) => policy.roots.some((root) => inside(f, root)) && /\.[cm]?[jt]sx?$/.test(f))
    .sort();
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
          expected: check === budgets ? files.filter((f) => inside(f, scope)) : files
        });
    }
  return rows;
}
export function analyze(
  dir: string,
  scratch: string,
  input: Input,
  policy: Policy,
  required: Required[],
  exception: (b: Budget) => string | undefined
) {
  const evidence: Record<string, unknown> = {},
    results: Result[] = [];
  const files = required.find((r) => r.check === graph)!.expected;
  const native = cruise(dir, policy.roots, scratch);
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
  const external = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {})
  ]);
  const source = inspectSources(dir, files, native.modules, config, external);
  const analysis = boundaries(policy, files, source.edges);
  const graphProblems = [...native.unresolved, ...source.unresolved, ...analysis.unresolved];
  const nativeFiles = new Set(native.modules.map((m) => m.source));
  const lint = new Map<string, ReturnType<typeof complexity>>();
  for (const row of required) {
    if (row.check !== graph && row.check !== budgets) continue;
    const isGraph = row.check === graph;
    const key = isGraph ? 'graph' : 'budget-' + results.length;
    const findings: Finding[] = isGraph ? [...analysis.findings] : [];
    const unresolved = isGraph ? [...graphProblems] : [];
    const result: Result = {
      schemaVersion: 1,
      check: row.check,
      scope: row.scope,
      observedInputSha256: digest(input),
      adapter: 'typescript-profile@0.1.0',
      tool: isGraph
        ? 'dependency-cruiser@18.9.0 + typescript@5.9.3'
        : 'dependency-cruiser@18.9.0 + eslint@10.16.0 + @typescript-eslint/parser@8.71.0',
      command: isGraph ? native.command : ['typescript-profile', 'measure', row.scope],
      rawExit: native.rawExit,
      reporter: 'json',
      evidenceRef: '#/evidence/' + key,
      covered: row.expected.filter((file) => nativeFiles.has(file)),
      unresolved,
      findings
    };
    results.push(result);
    if (isGraph) {
      evidence[key] = { native: native.raw, edges: source.edges };
      continue;
    }
    const measurements = [];
    for (const binding of policy.budgets.filter((b) => b.scope === row.scope)) {
      let value = 0,
        unit: string,
        definition: string;
      const witnesses: string[] = [];
      const targets = new Set<string>();
      const messages: Record<string, unknown> = {};
      if (binding.metric === 'distinct-imported-contexts') {
        unit = 'contexts';
        definition = 'Distinct resolved foreign source contexts, including erased types';
        unresolved.push(...graphProblems);
        for (const e of source.edges.filter((e) => inside(e.from, binding.scope))) {
          const target = analysis.owners.get(e.to);
          if (!target || target === analysis.owners.get(e.from)) continue;
          targets.add(target);
          witnesses.push(e.location + ' -> ' + e.to);
        }
        value = targets.size;
      } else {
        unit = 'decision paths per function';
        definition = 'Maximum ESLint 10.16.0 classic complexity, including implicit functions';
        for (const file of row.expected) {
          if (!lint.has(file)) lint.set(file, complexity(file, readFileSync(join(dir, file), 'utf8')));
          const measured = lint.get(file)!;
          messages[file] = measured.messages;
          unresolved.push(...measured.unresolved);
          for (const point of measured.points) {
            if (point.value > value) {
              value = point.value;
              witnesses.length = 0;
            }
            if (point.value === value) witnesses.push(point.location);
          }
        }
      }
      const approval = value > binding.threshold ? exception(binding) : undefined;
      const measurement = {
        ...binding,
        definition,
        unit,
        value,
        comparison: '>',
        witnesses,
        targetContexts: [...targets].sort(),
        messages,
        exception: approval
      };
      measurements.push(measurement);
      if (value > binding.threshold)
        findings.push({
          id: 'BUD-01:' + row.scope + ':' + binding.metric,
          rule: 'BUD-01',
          severity: binding.severity,
          location: witnesses[0] ?? row.scope,
          reason: binding.metric + ' ' + value + ' > ' + binding.threshold,
          exception: approval
        });
    }
    evidence[key] = { nativeGraph: '#/evidence/graph', measurements };
  }
  return { evidence, results };
}
