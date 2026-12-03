import { greenfieldProfile, inside } from '../core/public.js';
import type { Finding, Policy } from '../core/public.js';
import type { Edge } from './source.js';

export function boundaries(policy: Policy, files: string[], edges: Edge[]) {
  const unresolved: string[] = [],
    findings: Finding[] = [];
  const owners = new Map<string, string>(),
    layers = new Map<string, string>();
  for (const file of files) {
    const contexts = Object.entries(policy.contexts).filter(([, c]) => inside(file, c.root));
    if (contexts.length !== 1) unresolved.push('Missing or ambiguous context for ' + file);
    else owners.set(file, contexts[0][0]);
    const matched = Object.entries(policy.layers).filter(([, l]) => l.roots.some((r) => inside(file, r)));
    if (matched.length > 1 || (Object.keys(policy.layers).length && !matched.length))
      unresolved.push('Missing or ambiguous layer for ' + file);
    else if (matched.length) layers.set(file, matched[0][0]);
  }
  for (const c of Object.values(policy.contexts))
    for (const entry of [
      c.publicEntry,
      ...(policy.profile === greenfieldProfile ? (c.publicEntries ?? []) : [])
    ])
      if (!files.includes(entry)) unresolved.push('Missing public entry: ' + entry);
  const links = new Map<string, Map<string, Edge>>();
  const report = (e: Edge, code: string, reason: string) =>
    findings.push({
      id: ['DEP-01', code, e.location, e.to].join(':'),
      rule: 'DEP-01',
      severity: 'error',
      location: e.location,
      target: e.to,
      reason
    });
  for (const edge of edges) {
    const a = owners.get(edge.from),
      b = owners.get(edge.to),
      layer = layers.get(edge.from),
      target = layers.get(edge.to);
    if (layer && target && layer !== target && !policy.layers[layer].permits.includes(target))
      report(edge, 'layer', 'Forbidden layer direction ' + layer + ' -> ' + target);
    if (!a || !b || a === b) continue;
    const source = policy.contexts[a],
      dest = policy.contexts[b];
    if (!links.has(a)) links.set(a, new Map());
    links.get(a)!.set(b, edge);
    if (!policy.permittedContextEdges.some(([from, to]) => a === from && b === to))
      report(edge, 'direction', 'Forbidden context direction ' + a + ' -> ' + b);
    if (
      edge.to !== dest.publicEntry &&
      !(policy.profile === greenfieldProfile && dest.publicEntries?.includes(edge.to))
    )
      report(edge, 'private', 'Target bypasses the public entry of ' + b);
    if (source.role === 'business' && ['entry', 'assembly'].includes(dest.role))
      report(edge, 'bootstrap', 'Business module imports application bootstrap');
    if (source.role === 'assembly' && dest.role === 'assembly')
      report(edge, 'assembly', 'Consumer imports another assembly');
    if (source.role === 'business' && dest.role === 'business') {
      if (edge.kind === 'runtime' || edge.symbols === 'value')
        report(edge, 'business', 'Cross-business imports require fully erased public types');
      if (edge.symbols === 'unknown')
        unresolved.push('Unresolved public symbol at ' + edge.location + ' -> ' + edge.to);
    }
  }
  // DFS back edges provide a complete witness for each detected context cycle.
  const done = new Set<string>(),
    stack: string[] = [];
  const visit = (a: string) => {
    stack.push(a);
    for (const [b, edge] of links.get(a) ?? []) {
      const i = stack.indexOf(b);
      if (i >= 0) {
        const path = [...stack.slice(i), b];
        const legs = path.slice(1).map((next, j) => {
          const e = links.get(path[j])!.get(next)!;
          return e.location + ' -> ' + e.to;
        });
        report(edge, 'cycle', 'Context cycle ' + path.join(' -> ') + ': ' + legs.join(', '));
      } else if (!done.has(b)) visit(b);
    }
    stack.pop();
    done.add(a);
  };
  for (const ctx of Object.keys(policy.contexts).sort()) if (!done.has(ctx)) visit(ctx);
  return { owners, unresolved, findings };
}
