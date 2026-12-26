// Installed next to the accepted distribution. The adapter returns facts to v1 finish().
import { digest, finish } from '../node_modules/architecture-harness/dist/core/public.js';
import { isDeepStrictEqual as same } from 'node:util';

const origins = new Map([
  ['source', 'source-frame'],
  ['execution', 'driver-and-server'],
  ['outcome', 'rollback-and-snapshot']
]);
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
export function report(plan, payload, independent = [], failures = []) {
  const { input, change, obligations, operation } = plan;
  const row = { rule: 'UOW-01', check: 'transaction-participation', scope: operation,
    expected: obligations.map(o => o.id) };
  const gaps = new Set(failures), violations = new Set(independent);
  const links = new Map(), covered = [];
  if (payload?.version !== 1) gaps.add('Unsupported or missing evidence version');
  else if (!same(plan, payload.binding) || plan.rawSha256 !== digest(payload.adapter?.raw ?? null))
    gaps.add('Evidence binding or raw digest mismatch');
  else {
    for (const [field, target] of [['violations', violations], ['gaps', gaps]]) {
      if (!Array.isArray(payload[field])) gaps.add('Missing ' + field);
      else for (const message of payload[field]) {
        if (nonempty(message)) target.add(message);
        else gaps.add('Invalid ' + field);
      }
    }
    const witnesses = payload.adapter?.witnesses;
    if (!Array.isArray(payload.links) || !Array.isArray(witnesses)) gaps.add('Missing inventory');
    else {
      if (digest(witnesses) !== plan.inventorySha256) gaps.add('Witness inventory differs from capture');
      for (const l of payload.links) {
        const rule = obligations.find(o => o.id === l?.obligation);
        if (!rule || !rule.kinds.includes(l.kind) || l.operation !== operation ||
            l.run !== plan.run || !origins.has(l.kind) || l.origin !== origins.get(l.kind) ||
            !same(Object.keys(l).sort(), ['kind','obligation','operation','origin','run','witness']) ||
            !Number.isInteger(l.witness) ||
            !witnesses[l.witness]) {
          gaps.add('Unresolved link for ' + (l?.obligation ?? operation));
          continue;
        }
        const key = l.witness + '/' + l.kind;
        if (links.has(key)) gaps.add('Ambiguous witness ' + key);
        links.set(key, l);
      }
      for (const rule of obligations) {
        const indexes = witnesses.flatMap((w, index) => w?.obligation === rule.id ? [index] : []);
        if (indexes.length && indexes.every(i => rule.kinds.every(k =>
          links.get(i + '/' + k)?.obligation === rule.id))) covered.push(rule.id);
        else gaps.add('Missing required evidence for ' + rule.id);
      }
      if (witnesses.some(w => !row.expected.includes(w?.obligation))) gaps.add('Unclaimed witness');
    }
  }
  const findings = [...violations].map(reason => ({
    rule: row.rule, severity: 'error', id: row.rule + ':' + digest([operation, reason]),
    location: operation, reason
  }));
  const result = {
    schemaVersion: 1, check: row.check, scope: row.scope, observedInputSha256: digest(input),
    adapter: 'python-observation@1', tool: 'asyncpg 0.32.0 + PostgreSQL 18.3',
    command: ['python-observation', plan.fixture], rawExit: 0, reporter: 'json',
    evidenceRef: '#/evidence/backend', covered, findings,
    unresolved: [...gaps].map(g => operation + ': ' + g)
  };
  return finish(change, input, [row], [result], { backend: { plan, payload } }, [], []);
}
