import { canonicalDigest } from './postgres-schema.mjs';
import { isDeepStrictEqual as same } from 'node:util';
import { reviewedRow, reviewedLiteralRow, literalFragments, literalStatement } from './reviewed-receipts.mjs';
import { optedIn } from './shared-proof.mjs';
import { reviewParentLocks } from './parent-lock.mjs';
import { inspectWriteSites } from './write-sites.mjs';
import { followWrites } from './sql-effects.mjs';
import { inspectCommand, verifyShared } from './shared-transactions.mjs';

export async function planShared({ command, recipe, files, binding, publicEntries, proofContext }) {
  const sources = await inspectWriteSites(files, binding);
  if (sources.gaps.length) throw Error('Unresolved Git SQL inventory: ' + sources.gaps[0].reason);
  const { witnesses, blocking, gaps } = followWrites(binding.schema, sources.writes, binding.owners);
  if (gaps.length || blocking.length) throw Error('Unresolved Git write ownership');
  const ownership = { sites: sources.sites, witnesses,
    ...(Object.hasOwn(recipe.shared, 'parentLock')
      ? { parentOwners: binding.owners[recipe.shared.parentLock?.table] ?? [] } : {})
  };
  const inspection = await inspectCommand(command, recipe, ownership, publicEntries, files);
  return {
    version: recipe.shared.persistedReceipt ? 3 : 2,
    command,
    recipe,
    inspection,
    ownership,
    proofContext
  };
}

// A public return value has no separate run reference. A trace containing
// only another invocation's statements cannot attest to this return value.
function attributedLiteralTrace(trace, mode, runId, gap) {
  function invocation(run, expected) {
    if (Array.isArray(run?.events) && !run.events.every(literalStatement))
      gap('Missing literal SQL statement or completion metadata');
    if (!run || !Object.hasOwn(run, 'value') ||
        (Array.isArray(run.events) && run.events.some((event) => event?.runId === expected)))
      return run;
    const { value, ...observations } = run;
    return observations;
  }
  if (['race-commit', 'race-rollback', 'compatible-readers'].includes(mode)) {
    return { ...trace, first: invocation(trace.first, runId + '/first'),
      second: invocation(trace.second, runId + '/second') };
  }
  return invocation(trace, runId);
}

export async function replayShared({ plan, catalog, rows, summary, parentLocks = [] }, compare = false) {
  const generated = Boolean(plan.recipe.shared.persistedReceipt);
  if (!optedIn(plan.command, plan.recipe) || plan.version !== (generated ? 3 : 2))
    throw Error('Unknown scoped transaction proof');
  const gaps = [], blocking = [], observed = [];
  const commandId = plan.command.owner + '.' + plan.command.operation;
  const gap = (reason) => gaps.push({ location: commandId, reason });
  const entries = new Map();
  for (const [index, row] of rows.entries()) {
    if (!row || row.command !== commandId) continue;
    const id = canonicalDigest({
      version: plan.version,
      ...(generated ? { schedule: row.schedule ?? null } : {}),
      proofContext: plan.proofContext, id: commandId, mode: row.mode, branch: row.branch,
      table: row.table ?? null, fault: row.faultOwner ?? null
    });
    entries.set(id, entries.has(id) ? null : { row, index });
  }
  const expectations = [];
  let active, prior, after;
  const issueCount = () => gaps.length + blocking.length;
  const shared = await verifyShared({
    ...plan, catalog, gaps, blocking, observed, coveredSites: new Set(), reset() {},
    captureExpectation(scope) {
      const start = issueCount();
      prior = active;
      active = entries.get(scope.runId);
      after = false;
      const record = { ...scope, verified: false };
      if (!active || (!compare && active.index !== expectations.length))
        gap('Missing or out-of-order attributed run');
      expectations.push(record);
      return () => { record.verified = issueCount() === start; };
    },
    read(runId, stage) {
      if (generated) return active?.row.snapshots?.[stage];
      return active?.row[after ? 'after' : 'before'];
    },
    run({ mode, branch, table, faultOwner, schedule, runId }) {
      after = true;
      const row = active?.row;
      if (!row?.trace || row.mode !== mode || row.branch !== branch.id ||
          row.table !== table || row.faultOwner !== faultOwner || row.schedule !== schedule)
        return { failure: 'Missing attributed command trace', events: [] };
      if (generated && (!same(row.before, row.snapshots?.before?.tables) ||
          !same(row.after, row.snapshots?.after?.tables)))
        gap('Inconsistent snapshot projection');
      if (!generated && mode === 'retry' && (!prior || !same(prior.row.after, row.before)))
        gap('Retry fixture differs from committed state');
      return generated ? row.trace : attributedLiteralTrace(row.trace, mode, runId, gap);
    }
  }).catch((error) => {
    if (!compare) throw error;
    gap(error.message);
    return undefined;
  });
  const expected = new Set(expectations.map((e) => e.runId));
  if (expectations.length !== rows.length || expected.size !== expectations.length ||
      [...entries].some(([id, entry]) => !entry || !expected.has(id)))
    gap('Unexpected run count');
  if (!same(summary, shared) || !shared) {
    // When every literal execution is independently verified, a different
    // attributed participant is a contradiction. An absent summary is a gap.
    if (!generated && !issueCount() && summary && shared &&
        Array.isArray(summary.participants) && summary.participants.length === shared.participants.length &&
        summary.participants.every((p) => typeof p?.owner === 'string' && typeof p?.operation === 'string') &&
        summary.participants.some((p, i) =>
          p.owner !== shared.participants[i].owner || p.operation !== shared.participants[i].operation))
      blocking.push({ location: commandId, reason: 'Reported participant differs from verified execution' });
    else gap('Missing or inconsistent command summary');
  }
  const parent = await reviewParentLocks(plan, catalog, parentLocks);
  blocking.push(...parent.blocking);
  gaps.push(...parent.gaps);
  if (compare) {
    const identities = rows.map(() => null);
    const fragments = rows.map(() => null);
    let lastPosition = -1;
    for (const [index, scope] of expectations.entries()) {
      const entry = entries.get(scope.runId);
      if (!entry) continue;
      if (!generated) {
        fragments[entry.index] = literalFragments(entry.row, scope);
        if (!scope.verified) continue;
      }
      if (entry.index < lastPosition)
        blocking.push({ location: commandId, reason: 'Misordered attributed transaction runs' });
      lastPosition = Math.max(lastPosition, entry.index);
      if (!scope.verified) continue;
      const previous = expectations[index - 1];
      if (entry.row.mode === 'retry' && !identities[entries.get(previous?.runId)?.index]) continue;
      try {
        identities[entry.index] = generated
          ? reviewedRow(entry.row, scope, previous?.state, plan.recipe.shared)
          : reviewedLiteralRow(entry.row, scope, plan.recipe.shared);
      } catch (error) {
        gap(error.message);
      }
    }
    return { identities, blocking, gaps, parentIdentity: parent.identity, ...(!generated ? { fragments } : {}) };
  }
  if (gaps.length || blocking.length) {
    const error = Error('Transaction replay failed: ' +
      JSON.stringify({ blocking, gaps, observations: expectations.length, received: rows.length }));
    error.exitCode = gaps.length ? 2 : 1;
    throw error;
  }
  return { verified: true, observations: expectations.length };
}
