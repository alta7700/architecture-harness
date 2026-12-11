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
  return { version: 2, command, recipe, inspection, ownership, proofContext };
}

export async function replayShared({ plan, catalog, rows, summary }) {
  if (plan.version !== 2) throw Error('Unknown scoped transaction proof');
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
    read() {
      if (!rows[i]) throw Error('Missing required transaction run');
      if (!after) return rows[i].before;
      after = false;
      return rows[i++].after;
    },
    run({ mode, branch, table, faultOwner }) {
      const row = rows[i];
      if (
        row.command !== plan.command.owner + '.' + plan.command.operation ||
        row.mode !== mode ||
        row.branch !== branch.id ||
        row.table !== table ||
        row.faultOwner !== faultOwner
      )
        throw Error('Unexpected transaction receipt for ' + mode + '/' + branch.id);
      if (mode === 'retry' && !same(rows[i - 1]?.after, row.before))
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
