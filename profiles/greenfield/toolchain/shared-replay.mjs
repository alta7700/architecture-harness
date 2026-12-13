import { canonicalDigest } from './postgres-schema.mjs';
import { isDeepStrictEqual as same } from 'node:util';
import { reviewedRow } from './reviewed-receipts.mjs';
import { inspectWriteSites } from './write-sites.mjs';
import { followWrites } from './sql-effects.mjs';
import { inspectCommand, verifyShared } from './shared-transactions.mjs';

export async function planShared({ command, recipe, files, binding, publicEntries, proofContext }) {
  const sources = await inspectWriteSites(files, binding);
  if (sources.gaps.length) throw Error('Unresolved Git SQL inventory: ' + sources.gaps[0].reason);
  const { witnesses, blocking, gaps } = followWrites(binding.schema, sources.writes, binding.owners);
  if (gaps.length || blocking.length) throw Error('Unresolved Git write ownership');
  const ownership = { sites: sources.sites, witnesses };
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

export async function replayShared({ plan, catalog, rows, summary }, compare = false) {
  if (plan.version !== (plan.recipe.shared.persistedReceipt ? 3 : 2))
    throw Error('Unknown scoped transaction proof');
  let i = 0,
    after = false;
  const gaps = [],
    blocking = [],
    observed = [];
  const scoped = plan.version === 3;
  const commandId = plan.command.owner + '.' + plan.command.operation;
  const entries = new Map();
  if (scoped) {
    for (const [index, row] of rows.entries()) {
      if (!row || row.command !== commandId) continue;
      const id = canonicalDigest({
        version: 3,
        proofContext: plan.proofContext,
        id: commandId,
        mode: row.mode,
        branch: row.branch,
        schedule: row.schedule ?? null,
        table: row.table ?? null,
        fault: row.faultOwner ?? null
      });
      entries.set(id, entries.has(id) ? null : { row, index });
    }
  }
  const expectations = [];
  let active;
  const issueCount = () => gaps.length + blocking.length;
  const shared = await verifyShared({
    ...plan,
    captureExpectation: compare ? (scope) => expectations.push({ ...scope, issues: issueCount() }) : undefined,
    catalog,
    gaps,
    blocking,
    observed,
    coveredSites: new Set(),
    reset() {},
    read(runId, stage) {
      if (scoped) {
        if (stage === 'before') {
          active = entries.get(runId);
          if (!active || active.index !== i)
            gaps.push({ location: commandId, reason: 'Missing or out-of-order attributed run' });
        } else i++;
        return active?.row.snapshots?.[stage];
      }
      if (!rows[i]) throw Error('Missing required transaction run');
      if (!after) return stage ? rows[i].snapshots?.before : rows[i].before;
      after = false;
      const row = rows[i++];
      return stage ? row.snapshots?.after : row.after;
    },
    run({ mode, branch, table, faultOwner, schedule }) {
      const row = scoped ? active?.row : rows[i];
      if (scoped && !row?.trace) return { failure: 'Missing attributed command trace', events: [] };
      if (
        row.command !== plan.command.owner + '.' + plan.command.operation ||
        row.mode !== mode ||
        row.branch !== branch.id ||
        row.table !== table ||
        row.faultOwner !== faultOwner ||
        row.schedule !== schedule
      )
        throw Error('Unexpected transaction receipt for ' + mode + '/' + branch.id);
      if (
        plan.version === 3 &&
        (!same(row.before, row.snapshots?.before?.tables) || !same(row.after, row.snapshots?.after?.tables))
      )
        gaps.push({ location: row.command, reason: 'Inconsistent snapshot projection' });
      if (plan.version === 2 && mode === 'retry' && !same(rows[i - 1]?.after, row.before))
        throw Error('Retry fixture differs from committed state');
      after = true;
      return row.trace;
    }
  }).catch((error) => {
    if (!compare) throw error;
    gaps.push({ location: commandId, reason: error.message });
    return undefined;
  });
  const finalCount = issueCount();
  if (i !== rows.length || !same(summary, shared))
    gaps.push({ location: commandId, reason: 'Unexpected run count or summary' });
  if (compare) {
    if (!scoped) throw Error('Cross-run comparison requires a persisted receipt');
    const identities = rows.map(() => null);
    for (const [index, scope] of expectations.entries()) {
      const entry = entries.get(scope.runId);
      const nextCount = expectations[index + 1]?.issues ?? finalCount;
      if (!entry || entry.index !== index || nextCount !== scope.issues) continue;
      if (entry.row.mode === 'retry' && !identities[index - 1]) continue;
      try {
        identities[index] = reviewedRow(entry.row, scope, expectations[index - 1]?.state, plan.recipe.shared);
      } catch (error) {
        gaps.push({ location: commandId, reason: error.message });
      }
    }
    return { identities, blocking, gaps };
  }
  if (gaps.length || blocking.length) {
    const error = Error(
      'Transaction replay failed: ' +
        JSON.stringify({ blocking, gaps, observations: i, received: rows.length })
    );
    error.exitCode = scoped && !gaps.length ? 1 : 2;
    throw error;
  }
  return { verified: true, observations: i };
}
