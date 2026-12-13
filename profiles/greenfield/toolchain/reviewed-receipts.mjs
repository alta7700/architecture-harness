import { canonicalDigest } from './postgres-schema.mjs';
import { decimalInt8, receiptInstant } from './persisted-receipt.mjs';
import { attemptKey } from './terminal-evidence.mjs';

// Called only after successful replay of the entire command. Project the two
// generated fields only where the protected result template binds them.
function resultIdentity(value, template) {
  if (!template || typeof template !== 'object') return value;
  if (Object.hasOwn(template, '$order'))
    return ['number', 'createdAt'].includes(template.field) ? template : value;
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v, i) => resultIdentity(v, template[i]));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resultIdentity(v, template[k])]));
}

function relativeRun(fact, expected, role) {
  if (fact.runId !== expected) throw Error('Mismatched run attribution in reviewed receipt');
  fact.runId = role;
}

function snapshotIdentity(fact, runId, state, binding) {
  relativeRun(fact, runId, 'run');
  // Replay established complete table membership, exact business values,
  // and a one-to-one census, including the previous committed state on retry.
  fact.tables = state;
  for (const [table, { keys }] of Object.entries(binding.census ?? {}))
    fact.census[table] = state[table].map((row) => Object.fromEntries(keys.map((k) => [k, row[k]])));
  const { digest, ...facts } = fact;
  fact.digest = canonicalDigest(facts);
}

export function reviewedRow(original, scope, previous, shared) {
  const row = structuredClone(original);
  const binding = shared.persistedReceipt;
  const { runId, branch, second, state } = scope;
  const before = row.mode === 'retry' ? previous : shared.empty;
  snapshotIdentity(row.snapshots.before, runId, before, binding);
  snapshotIdentity(row.snapshots.after, runId, state, binding);
  row.before = before;
  row.after = state;
  function traceIdentity(trace, role, subject, expectedResult) {
    const expectedId = role === 'run' ? runId : runId + '/' + role;
    if (Object.hasOwn(trace, 'value')) trace.value = resultIdentity(trace.value, expectedResult);
    for (const event of trace.events) {
      relativeRun(event, expectedId, role);
      const allocation = event.allocation;
      if (allocation && event.rowCount === 1 && event.sql === binding.allocation.sql &&
          event.locations.includes(binding.allocation.site)) {
        if (decimalInt8(allocation.number)) allocation.number = { generated: 'number' };
        if (receiptInstant(allocation.createdAt)) allocation.createdAt = { generated: 'createdAt' };
      }
      const stored = event.recovery?.stored;
      if (stored && event.sql === shared.recoveryRead && stored[binding.reference] != null) {
        const key = attemptKey(shared, subject);
        const saved = original.after[shared.recovery.table].find(
          (r) => r[shared.recovery.claim.keyColumn] === key
        );
        if (saved && String(saved[binding.reference]) === String(stored[binding.reference]))
          stored[binding.reference] = { attempt: subject.id, field: 'number', type: typeof stored[binding.reference] };
      }
    }
  }
  if (row.trace.pair) {
    traceIdentity(row.trace.first, 'first', branch, row.mode === 'race-rollback' ? undefined : branch.result);
    traceIdentity(row.trace.second, 'second', second,
      row.mode === 'race-commit' ? second.replayResult : second.result);
    if (row.mode === 'compatible-readers')
      for (const event of row.trace.pair.allocation.events)
        relativeRun(event, runId + '/' + event.side, event.side);
  } else {
    let template;
    if (row.mode === 'branch') template = branch.result;
    if (row.mode === 'retry') template = branch.replayResult;
    if (row.mode.startsWith('conflict-')) template = scope.conflictResult;
    traceIdentity(row.trace, 'run', branch, template);
    if (row.mode === 'late')
      for (const stage of ['during', 'after'])
        for (const op of Object.keys(shared.late)) relativeRun(row.trace.expiry[stage][op], runId, 'run');
  }
  return canonicalDigest(row);
}
