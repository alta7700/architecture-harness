import assert from 'node:assert/strict';
import test from 'node:test';
import { commandReferences } from '../dist/driver/transition.js';
import { order } from '../profiles/greenfield/transitions/fixture/order/order.mjs';
import { enrollment } from '../profiles/greenfield/transitions/fixture/enrollment.mjs';

function validate(fixture, change = () => {}) {
  const { command, recipe, owners } = structuredClone(fixture);
  const contexts = Object.fromEntries(
    command.participants.map((p) => {
      const file = p.entry.split('#')[0];
      return [p.owner, { role: 'business', publicEntry: file, root: file.slice(0, file.lastIndexOf('/')) }];
    })
  );
  contexts.Bootstrap = { root: 'apps/api/src/app/bootstrap', role: 'assembly' };
  contexts.Postgres = { root: 'apps/api/src/infrastructure/postgres', role: 'component' };
  change(command, recipe, owners);
  commandReferences(
    command,
    { contexts },
    owners,
    { commands: { [command.owner + '.' + command.operation]: recipe } },
    command.store
  );
}
test('prospective scope binds real writer targets and both reader preconditions', () => {
  validate(enrollment);
  validate(order);
  const reader = (cmd) => cmd.participants.find((p) => p.access === 'read');
  for (const change of [
    (c) => {
      reader(c).reads = [];
    },
    (c) => {
      reader(c).writes = ['public.item_prices'];
    },
    (c) => {
      reader(c).repository = 'elsewhere.ts#quote';
    },
    (c) => {
      reader(c).reads.push('public.unknown');
    },
    (_, r) => {
      r.shared.conflicts['public.item_stops'].owner = 'Orders';
    },
    (c) => {
      c.participants[0].access = 'read';
    },
    (_, r) => {
      r.shared.recovery.claim.lookupSite = 'unknown.ts:1';
    },
    (_, r) => {
      r.shared.recovery.terminalColumns = [];
    },
    (_, r, owners) => {
      owners['public.item_prices'] = ['Orders'];
    }
  ])
    assert.throws(() => validate(order, change));
});
