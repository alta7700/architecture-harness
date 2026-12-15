import { isDeepStrictEqual as same } from 'node:util';
import { canonicalDigest, qualifiedName } from './postgres-schema.mjs';
import { inside, optedIn } from './shared-proof.mjs';
import { sqlStatements } from './sql-effects.mjs';
import { replayParentLock } from './parent-lock-run.mjs';

// Compare parse trees so comments and whitespace do not change the contract.
// Parameter and result column are needed by the worker to attribute the row.
export async function resolveParentLock({ command, recipe, ownership, inspection, catalog }) {
  const b = recipe.shared.parentLock;
  if (!b || !optedIn(command, recipe) || recipe.shared.persistedReceipt)
    throw Error('A parent lock requires an eligible version 2 shared transaction');
  const table = qualifiedName(b.table);
  const key = b.keyColumn;
  if (
    typeof key !== 'string' ||
    !/^[a-z_][a-z0-9_]*$/.test(key) ||
    !(typeof b.value === 'string' || Number.isSafeInteger(b.value)) ||
    b.parameterIndex !== 0 ||
    !same(
      await sqlStatements(b.sql),
      await sqlStatements(
        'SELECT "' +
          key +
          '" FROM ' +
          table
            .split('.')
            .map((n) => '"' + n + '"')
            .join('.') +
          ' WHERE "' +
          key +
          '" = $1 FOR UPDATE'
      )
    )
  )
    throw Error('Unresolved parent locking SELECT or bound key');
  const relation = catalog.relations.find((r) => r.name === table);
  const columns = catalog.columns.filter((c) => c.relation === table).sort((a, b) => a.position - b.position);
  const primary = catalog.constraints.filter((c) => c.relation === table && c.type === 'p');
  if (
    relation?.relkind !== 'r' ||
    relation.relrowsecurity ||
    relation.relispartition ||
    catalog.inheritance.some((r) => r.parent === table || r.child === table) ||
    catalog.rules.some((r) => r.relation === table) ||
    !columns.find((c) => c.name === key)?.required ||
    primary.length !== 1 ||
    !primary[0].convalidated ||
    !primary[0].conenforced ||
    primary[0].condeferrable ||
    primary[0].definition !== 'PRIMARY KEY (' + key + ')'
  )
    throw Error('Unsupported or unresolved parent table or primary key: ' + table);
  const writer = inspection.specs.find(
    (p) => p.owner === command.owner && p.operation === b.operation && p.access !== 'read'
  );
  const matching = ownership.sites.filter((s) => s.location === b.site && s.sql === b.sql);
  if (
    !writer ||
    !same(ownership.parentOwners, [writer.owner]) ||
    Object.hasOwn(recipe.shared.observations, table) ||
    !inside(b.site, writer.repository) ||
    matching.length !== 1 ||
    matching[0].actor !== writer.owner ||
    !same(matching[0].reads, [table]) ||
    matching[0].effects.length
  )
    throw Error('Unresolved parent lock source, owning writer or immutable target');
  const branches = [b.first, b.second].map((id) => inspection.branches.find((row) => row.id === id));
  const attempts = branches.map((row) => row?.arguments[recipe.shared.recovery.argumentIndex]);
  if (
    branches.some((row) => row?.kind !== 'success' || !row.participants.includes(writer.owner)) ||
    attempts.some((id) => !((typeof id === 'string' && id.length) || Number.isSafeInteger(id))) ||
    same(attempts[0], attempts[1]) ||
    !same(Object.keys(b.orders ?? {}).sort(), ['AB', 'BA'])
  )
    throw Error('Parent locking schedules need two distinct request keys and both arrival orders');
  for (const expect of Object.values(b.orders)) {
    if (
      !expect ||
      !Object.hasOwn(expect, 'first') ||
      !Object.hasOwn(expect, 'second') ||
      !same(Object.keys(expect.state ?? {}).sort(), Object.keys(recipe.shared.empty).sort()) ||
      !Object.values(expect.state).every(Array.isArray)
    )
      throw Error('Missing bound parent lock results and final state');
  }
  return {
    ...b,
    columns: columns.map(({ name, type }) => ({ name, type })),
    writer,
    useCase: inspection.useCase
  };
}

export async function reviewParentLocks(proof, catalog, entries) {
  const commandId = proof.command.owner + '.' + proof.command.operation;
  const outcome = { blocking: [], gaps: [], identity: null };
  try {
    if (
      !Array.isArray(entries) ||
      entries.length !== Number(Object.hasOwn(proof.recipe.shared, 'parentLock'))
    )
      throw Error('Missing, duplicate or unbound parent lock record');
    if (!entries.length) return outcome;
    if (entries[0]?.command !== commandId) throw Error('Wrong command on parent lock record');
    const plan = await resolveParentLock({ ...proof, catalog });
    const checked = await replayParentLock({ ...proof, plan, catalog, evidence: entries[0] });
    for (const reason of checked.blocking) outcome.blocking.push({ location: commandId, reason });
    for (const reason of checked.gaps) outcome.gaps.push({ location: commandId, reason });
    if (checked.stable == null && !outcome.blocking.length && !outcome.gaps.length)
      throw Error('Missing stable parent lock evidence');
    if (!outcome.blocking.length && !outcome.gaps.length) outcome.identity = canonicalDigest(checked.stable);
  } catch (error) {
    outcome.gaps.push({ location: commandId, reason: error.message });
  }
  return outcome;
}
