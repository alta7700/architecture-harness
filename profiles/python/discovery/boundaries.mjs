import { digest } from '../node_modules/architecture-harness/dist/core/public.js';

const sameSite = (a, b) => a && b && a.path === b.path && a.name === b.name;
export function boundaries(before, after, adopted, transition) {
  const graph = after.graph;
  const issues = [...(graph?.issues ?? [])], gaps = [...(graph?.gaps ?? [])];
  if (graph?.version !== 1) gaps.push('Missing Grimp and AST inventory');
  for (const e of graph?.edges ?? []) {
    if (!e.owner || !e.context || e.owner === e.context || !e.guard) continue;
    if (!adopted) gaps.push(e.location + ' unreviewed type dependency');
    else if (!adopted.policy.permittedContextEdges?.some(([a,b]) => a === e.owner && b === e.context))
      issues.push({ location: e.location, reason: 'Unapproved type dependency ' + e.target });
  }
  const dispatch = {};
  for (const [variant, raw] of Object.entries(after.observations)) {
    const operations = new Set([...raw.traces[0].registrations,...(before.observations[variant]?.traces[0].registrations ?? [])].map(r=>r.operation));
    dispatch[variant] = [];
    for (const operation of operations) {
      const registered = raw.traces[0].registrations.filter(r => r.operation === operation);
      const source = graph?.routes.filter(r => r.operation === operation) ?? [];
      const existing = before.observations[variant]?.traces[0].registrations.find(r => r.operation === operation);
      const expected = existing ?? (transition?.intent.return.operation === operation ?
        { bindings:{handle:transition.handler}, origin:transition.implementation } : null);
      const calls = raw.traces.find(t => t.operation === operation)?.calls ?? [];
      const active = registered[0];
      const location = variant + ' ' + operation;
      const fail = reason => issues.push({ location, reason });
      const gap = reason => gaps.push(location + ': ' + reason);
      const keys = Object.keys(expected?.bindings ?? {});
      const key = keys[0];
      const original = expected?.bindings[key];
      const declaration = graph?.handlers.filter(fn => sameSite(fn,original) && fn.owner === source[0]?.owner) ?? [];
      const handler = declaration[0];
      const record = { operation, source, declaration, expected, registered, calls };
      dispatch[variant].push(record);
      if (source.length !== 1 || registered.length !== 1 || declaration?.length !== 1 || !handler)
        gap('ambiguous or missing source, registration or handler');
      if (keys.length!==1 || !original) gap('missing base handler registration');
      else if (handler && !sameSite(original,handler))
        fail('Handler declaration differs from base registration');
      if (!active) continue;
      if (source.length && !source.some(s => s.path === 'src/' + active.endpoint.path &&
          s.line === active.endpoint.line && s.name === active.endpoint.name.split('.').at(-1)))
        fail('Registered endpoint differs from declaration');
      if (!calls.some(c => sameSite(c, active.endpoint) && c.line === active.endpoint.line))
        gap('unexercised endpoint');
      const bound = active.bindings[key];
      if (!bound) gap('unresolved registered handler');
      if (bound && handler && (!sameSite(bound, handler) || bound.line !== handler.line)) fail('Registered handler differs from base declaration');
      if (bound && !calls.some(c => sameSite(c, bound) && c.line === bound.line))
        gap('unexercised registered handler');
      if (handler && !calls.some(c => sameSite(c,handler) && c.line === handler.line)) {
        gap('missing original handler invocation');
        if (bound && calls.some(c => sameSite(c,bound))) fail('Invoked replacement handler');
      }
    }
  }
  return { dispatch, gaps, findings: issues.map(({ location, reason }) => ({
    rule: 'DEP-01', severity: 'error', location, reason, id: 'DEP-01:' + digest([location,reason])
  })) };
}
