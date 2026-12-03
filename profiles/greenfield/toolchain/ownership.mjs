import { createHash } from 'node:crypto';
import { inspectCatalog } from './postgres-catalog.mjs';
import { followWrites } from './sql-effects.mjs';
import { inspectWriteSites } from './write-sites.mjs';
import { isDeepStrictEqual } from 'node:util';

export async function checkOwnership(files, binding, connection, migrationFiles = {}) {
  const source = await inspectWriteSites(files, binding);
  const gaps = [...source.gaps];
  const histories = binding.histories ?? [];
  if (!histories.length || !Object.keys(binding.migrations ?? {}).length)
    gaps.push({
      location: 'migrations',
      reason: 'Missing migration identities or applied-version inventory'
    });
  for (const [file, hash] of Object.entries(binding.migrations ?? {}))
    if (
      typeof migrationFiles[file] !== 'string' ||
      createHash('sha256').update(migrationFiles[file]).digest('hex') !== hash
    )
      gaps.push({ location: file, reason: 'Migration source differs from the accepted revision' });
  let catalog;
  try {
    catalog = inspectCatalog(connection, histories);
    for (const { name } of catalog.schema.tables) {
      if (histories.some((h) => h.table === name)) continue;
      const owners = binding.owners[name];
      if (!Array.isArray(owners) || owners.length !== 1 || !Object.hasOwn(binding.contexts, owners[0]))
        gaps.push({ location: name, reason: 'Dataset lacks a unique bound context' });
    }
    for (const name of Object.keys(binding.owners))
      if (!catalog.schema.tables.some((t) => t.name === name))
        gaps.push({ location: name, reason: 'Bound dataset is absent from the live schema' });
    for (const [i, history] of histories.entries())
      if (!isDeepStrictEqual(history.rows, catalog.applied[i]))
        gaps.push({ location: history.table, reason: 'Applied migrations differ from the accepted history' });
    for (const site of source.sites)
      for (const read of site.reads) {
        const t = catalog.schema.tables.find((row) => row.name === read);
        if (
          t?.kind !== 'r' ||
          t.rls ||
          catalog.schema.inheritance.some((i) => i.parent === read || i.child === read)
        )
          gaps.push({ location: site.location, reason: 'Unclassified read-side effects on ' + read });
      }
    if (!isDeepStrictEqual(binding.schema, catalog.schema))
      gaps.push({
        location: 'pg_catalog',
        reason: 'Live PostgreSQL schema differs from the accepted inventory'
      });
  } catch (error) {
    gaps.push({ location: 'pg_catalog', reason: error.message });
  }
  const effects = followWrites(catalog?.schema, source.writes, binding.owners);
  gaps.push(...effects.gaps);
  return {
    exit: gaps.length ? 2 : effects.blocking.length ? 1 : 0,
    covered: source.covered,
    sites: source.sites,
    catalog,
    witnesses: effects.witnesses,
    blocking: effects.blocking,
    gaps
  };
}
