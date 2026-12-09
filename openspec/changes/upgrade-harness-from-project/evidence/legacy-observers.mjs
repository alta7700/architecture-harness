import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Supply an installation produced by the 0.3.0 kit. Exercise the released observer boundary
// with neutral SQL. The metadata callback terminates the positive control before any GRANT.
const checker = resolve(process.argv[2]);
const archive = join(checker, 'architecture-harness-greenfield-tools-0.3.0.tgz');
const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
assert.equal(hash, 'cd3377885cc5aa8d68c6558212863920bc90cbb19fc393834469defbcf21b6e3');
const tools = join(checker, 'node_modules/architecture-harness-greenfield-tools');
const { sqlEffects } = await import(pathToFileURL(join(tools, 'sql-effects.mjs')));
const { inspectFixture } = await import(pathToFileURL(join(tools, 'transaction-fixtures.mjs')));
const reachedGrant = 'Control reached reader grant';
const result = [];
for (const [label, observe, expected] of [
  ['count', 'SELECT count(*) FROM public.shelves', []],
  ['any', 'SELECT bool_or(available) FROM public.shelves', ['Unclassified SQL function: bool_or']],
  ['all', 'SELECT bool_and(available) FROM public.shelves', ['Unclassified SQL function: bool_and']],
  ['summary', 'WITH counts AS (SELECT count(*) AS n FROM public.shelves) SELECT n FROM counts',
    ['Read requires an identified local relation']]
]) {
  const commands = { 'Storage.inspect': { observe, reset: '' } };
  const transition = { baseSchemaFiles: [], historyTables: [], expectedPrivileges: [], baseCommands: commands, baseGrants: '' };
  const fx = await sqlEffects(observe);
  assert.deepEqual(fx.gaps, expected);
  const witness = (sql) => {
    if (sql.startsWith('GRANT USAGE ON SCHEMA public TO probe_reader;')) throw Error(reachedGrant);
    assert.ok(sql.includes('pg_constraint'));
    return '[]';
  };
  const outcome = expected.length ? 'Unresolved legacy observer scope' : reachedGrant;
  await assert.rejects(inspectFixture({
    transition, probes: { commands, grants: '' }, files: {}, inventory: { commands: [{ owner: 'Storage', operation: 'inspect' }] },
    ownership: {}, baselineSql: witness, candidateSql: witness
  }), { message: outcome });
  result.push({ label, scopeGaps: expected, outcome });
}
console.log(JSON.stringify({ toolchainSha256: hash, result }, null, 2));
