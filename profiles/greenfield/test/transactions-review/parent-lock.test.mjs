import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveParentLock, reviewParentLocks } from '../../toolchain/parent-lock.mjs';
import { verifyObservedPrivileges } from '../../toolchain/transaction-fixtures.mjs';

const table = 'public.desks';
const site = 'registry.ts:11';
function inputs() {
  const sql = 'SELECT desk_id FROM public.desks WHERE desk_id = $1 FOR UPDATE';
  const binding = {
    table,
    keyColumn: 'desk_id',
    value: 'west',
    site,
    sql,
    operation: 'acquire',
    parameterIndex: 0,
    first: 'first',
    second: 'second',
    orders: Object.fromEntries(
      ['AB', 'BA'].map((order) => [
        order,
        {
          first: 'RECORDED',
          second: 'STALE',
          state: { 'public.revisions': [{ version: 1 }] }
        }
      ])
    )
  };
  return {
    command: {
      owner: 'Registry',
      operation: 'record',
      participants: [{ access: 'write' }, { access: 'read' }]
    },
    recipe: {
      shared: {
        parentLock: binding,
        recovery: { argumentIndex: 0 },
        observations: { 'public.revisions': 'SELECT version FROM public.revisions' },
        empty: { 'public.revisions': [] }
      }
    },
    inspection: {
      specs: [
        { owner: 'Registry', operation: 'acquire', repository: { file: 'registry.ts', first: 7, last: 15 } }
      ],
      branches: ['first', 'second'].map((id) => ({
        id,
        kind: 'success',
        arguments: [id],
        participants: ['Registry']
      }))
    },
    ownership: {
      parentOwners: ['Registry'],
      sites: [{ location: site, sql, actor: 'Registry', reads: [table], effects: [] }]
    },
    catalog: {
      relations: [{ name: table, relkind: 'r' }],
      inheritance: [],
      rules: [],
      columns: [
        { relation: table, name: 'caption', type: 'text', position: 2 },
        { relation: table, name: 'desk_id', type: 'text', required: true, position: 1 }
      ],
      constraints: [
        {
          relation: table,
          type: 'p',
          convalidated: true,
          conenforced: true,
          definition: 'PRIMARY KEY (desk_id)'
        }
      ]
    }
  };
}

test('the lock belongs to the reviewed writer, immutable parent and two distinct requests', async () => {
  const args = inputs();
  const resolved = await resolveParentLock(args);
  assert.deepEqual(resolved.columns, [
    { name: 'desk_id', type: 'text' },
    { name: 'caption', type: 'text' }
  ]);
  for (const change of [
    (v) => {
      v.ownership.parentOwners = ['Operators'];
    },
    (v) => {
      v.ownership.sites[0].actor = 'Operators';
    },
    (v) => {
      v.ownership.sites[0].location = 'other.ts:11';
    },
    (v) => {
      v.inspection.specs[0].repository.last = 9;
    },
    (v) => {
      v.catalog.columns[1].required = false;
    },
    (v) => {
      v.catalog.constraints[0].definition = 'PRIMARY KEY (desk_id, caption)';
    },
    (v) => {
      v.recipe.shared.observations[table] = 'SELECT desk_id FROM public.desks';
    },
    (v) => {
      v.recipe.shared.persistedReceipt = {};
    },
    (v) => {
      v.command.participants = [{ access: 'write' }];
    },
    (v) => {
      v.inspection.branches[1].arguments[0] = 'first';
    },
    (v) => {
      delete v.recipe.shared.parentLock.orders.BA;
    }
  ]) {
    const candidate = inputs();
    change(candidate);
    await assert.rejects(resolveParentLock(candidate));
  }
});

test('one SQL statement must lock the bound primary key using a blocking equality lookup', async () => {
  const candidate = inputs(),
    binding = candidate.recipe.shared.parentLock;
  const before = 'SELECT desk_id FROM public.desks WHERE desk_id = $1';
  for (const sql of [
    before,
    before + ' FOR SHARE',
    before + ' FOR UPDATE NOWAIT',
    before + ' FOR UPDATE SKIP LOCKED',
    before.replace(' = ', ' > ') + ' FOR UPDATE',
    before.replace('desk_id =', 'caption =') + ' FOR UPDATE',
    before + ' FOR UPDATE; SELECT 1',
    'WITH written AS (UPDATE public.desks SET caption = caption) ' + before + ' FOR UPDATE'
  ]) {
    binding.sql = sql;
    candidate.ownership.sites[0].sql = sql;
    await assert.rejects(resolveParentLock(candidate));
  }
});

test('only the proven UPDATE column and independently observed reader columns receive credit', async () => {
  const candidate = inputs();
  const plan = await resolveParentLock(candidate);
  const arg = {
    probes: {},
    inventory: { commands: [] },
    ownership: {},
    schema: { catalog: candidate.catalog },
    observed: []
  };
  const privilege = (role, object, privilege) => ({ role, object, privilege });
  const minimum = privilege('probe', 'column:public.desks.desk_id', 'UPDATE');
  for (const extra of [
    privilege('probe', 'table:public.desks', 'UPDATE'),
    privilege('probe', 'column:public.desks.caption', 'UPDATE'),
    privilege('probe_reader', 'column:public.desks.desk_id', 'UPDATE'),
    privilege('probe_reader', 'table:public.desks', 'SELECT')
  ])
    await assert.rejects(
      verifyObservedPrivileges({ ...arg, verifiedParentLocks: [plan], expectedPrivileges: [minimum, extra] })
    );
  await assert.rejects(verifyObservedPrivileges({ ...arg, expectedPrivileges: [minimum] }));
  await verifyObservedPrivileges({
    ...arg,
    verifiedParentLocks: [plan],
    expectedPrivileges: [minimum, privilege('probe_reader', 'column:public.desks.caption', 'SELECT')]
  });
  assert.equal((await reviewParentLocks(candidate, candidate.catalog, [])).gaps.length, 1);
});
