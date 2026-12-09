import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { budgets, digest, graph, isGreenfield, inside } from '../core/public.js';
import type { Edge } from './source.js';
import type { Budget, Finding, Input, Policy, Required, Result } from '../core/public.js';
import { boundaries } from './boundaries.js';
import { complexity, cruise, toolchainProblems } from './native.js';
import { inspectSources } from './source.js';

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

  const greenfield = isGreenfield(policy.profile) ? policy.greenfield : undefined;
  const selected = greenfield?.workspaces ?? [
    { root: '', config: 'tsconfig.json', manifest: 'package.json' }
  ];
  const templateCode = new Map<string, { text: string; line: number }[]>();
  const storefrontFindings: Finding[] = [];
  const parts = selected.map((w) => {
    const roots = w.root ? [w.root] : policy.roots;
    const manifest = JSON.parse(readFileSync(join(dir, w.manifest), 'utf8'));
    const config = JSON.parse(readFileSync(join(dir, w.config), 'utf8'));
    if ('role' in w && w.role === 'astro') {
      const tools = process.env.HARNESS_GREENFIELD_TOOLS!;
      const { inspectStorefront } = createRequire(import.meta.url)(join(tools, 'storefront-source.mjs'));
      const inputs = required.find((r) => r.check === 'public-contracts')!.expected;
      const all = Object.fromEntries(
        [...new Set([...inputs, ...greenfield!.assets])].map((p) => [
          p,
          /\.(?:astro|[cm]?[jt]sx?)$/.test(p) ? readFileSync(join(dir, p), 'utf8') : ''
        ])
      );
      const observed = inspectStorefront({
        files: all,
        root: w.root,
        sdk: greenfield!.generatedRoot,
        assets: greenfield!.assets,
        dependencies: Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })
      });
      for (const [file, parts] of Object.entries(observed.code))
        templateCode.set(file, parts as { text: string; line: number }[]);
      for (const finding of observed.blocking)
        storefrontFindings.push({
          rule: 'DEP-01',
          severity: 'error',
          id: 'DEP-01:' + finding.location + ':' + finding.reason,
          ...finding
        });
      return {
        native: {
          command: ['astro-compiler', 'inspect'],
          rawExit: 0,
          raw: { files: observed.covered },
          unresolved: [] as string[],
          modules: observed.covered.map((source: string) => ({ source, dependencies: [] }))
        },
        source: {
          edges: observed.edges as Edge[],
          unresolved: observed.gaps.map(
            (g: { location: string; reason: string }) => g.location + ': ' + g.reason
          )
        },
        config: w.config
      };
    }
    if (config.extends || config.references || config.compilerOptions?.plugins)
      throw Error('Unsupported external compiler configuration');
    const native = cruise(dir, roots, scratch, w.config);
    const external = new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {})
    ]);
    const selectedFiles = files.filter((f) => roots.some((root) => inside(f, root)));
    const source = inspectSources(
      dir,
      selectedFiles,
      native.modules,
      config,
      external,
      dirname(join(dir, w.config)),
      greenfield?.assets
    );
    return { native, source, config: w.config };
  });
  const native = {
    command: parts.length === 1 ? parts[0].native.command : ['greenfield-workspace-graphs'],
    rawExit: parts.find((p) => p.native.rawExit)?.native.rawExit ?? 0,
    raw: parts.length === 1 ? parts[0].native.raw : parts.map((p) => ({ config: p.config, ...p.native.raw }))
  };
  const edges = parts.flatMap((p) => p.source.edges);
  const analysis = boundaries(policy, files, edges);
  const graphProblems = [
    ...toolchainProblems(),
    ...parts.flatMap((p) => [...p.native.unresolved, ...p.source.unresolved]),
    ...analysis.unresolved
  ];
  const nativeFiles = new Set(
    parts.flatMap((p) => p.native.modules.map((m: { source: string }) => m.source))
  );
  const lint = new Map<string, ReturnType<typeof complexity>>();
  for (const row of required) {
    if (row.check !== graph && row.check !== budgets) continue;
    const isGraph = row.check === graph;
    const key = isGraph ? 'graph' : 'budget-' + results.length;
    const findings: Finding[] = isGraph ? [...analysis.findings, ...storefrontFindings] : [];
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
      evidence[key] = { native: native.raw, edges };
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
        for (const e of edges.filter((e) => inside(e.from, binding.scope))) {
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
          if (!lint.has(file)) {
            try {
              if (file.endsWith('.astro')) {
                const pieces = templateCode.get(file);
                if (!pieces) throw Error('Missing template source');
                const values = pieces.map((part) =>
                  complexity(file + '.ts', '\n'.repeat(part.line - 1) + part.text)
                );
                lint.set(file, {
                  points: values.flatMap((v) =>
                    v.points.map((p) => ({ ...p, location: p.location.replace('.astro.ts:', '.astro:') }))
                  ),
                  messages: values.flatMap((v) => v.messages),
                  unresolved: values.flatMap((v) => v.unresolved)
                });
              } else lint.set(file, complexity(file, readFileSync(join(dir, file), 'utf8')));
            } catch {
              unresolved.push('Missing or unreadable complexity input: ' + file);
              continue;
            }
          }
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

export { discoverWorkspaces } from './onboarding.js';
