import { isDeepStrictEqual as same } from 'node:util';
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
  return { version: recipe.shared.persistedReceipt ? 3 : 2, command, recipe, inspection, ownership, proofContext };
}

export async function replayShared({ plan, catalog, rows, summary }) {
  if (plan.version !== (plan.recipe.shared.persistedReceipt ? 3 : 2)) throw Error('Unknown scoped transaction proof');
  let i = 0,
    after = false;
  const gaps = [],
    blocking = [],
    observed = [];
  const shared = await verifyShared({
    ...plan,
    catalog,
    gaps,
    blocking,
    observed,
    coveredSites: new Set(),
    reset() {},
    read(runId, stage) {
      if (!rows[i]) throw Error('Missing required transaction run');
      if (!after) return stage ? rows[i].snapshots?.before : rows[i].before;
      after = false;
      const row = rows[i++];
      return stage ? row.snapshots?.after : row.after;
    },
    run({ mode, branch, table, faultOwner, schedule }) {
      const row = rows[i];
      if (
        row.command !== plan.command.owner + '.' + plan.command.operation ||
        row.mode !== mode ||
        row.branch !== branch.id ||
        row.table !== table ||
        row.faultOwner !== faultOwner || row.schedule !== schedule
      )
        throw Error('Unexpected transaction receipt for ' + mode + '/' + branch.id);
      if (plan.version === 3 && (!same(row.before,row.snapshots?.before?.tables) || !same(row.after,row.snapshots?.after?.tables)))
        gaps.push({location:row.command,reason:'Inconsistent snapshot projection'});
      if (plan.version === 2 && mode === 'retry' && !same(rows[i - 1]?.after, row.before))
        throw Error('Retry fixture differs from committed state');
      after = true;
      return row.trace;
    }
  });
  if (gaps.length || blocking.length || i !== rows.length || !same(summary, shared))
    throw Error(
      'Transaction replay failed: ' +
        JSON.stringify({ blocking, gaps, observations: i, received: rows.length })
    );
  return { verified: true, observations: i };
}
