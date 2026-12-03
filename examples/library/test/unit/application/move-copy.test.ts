import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMoveCopy,
  type MoveRepository
} from '../../../apps/api/src/modules/storage/application/move-copy.ts';

for (const scenario of [
  'equal',
  'unknown copy',
  'stale',
  'replay',
  'unknown destination',
  'full',
  'available'
] as const) {
  test('move with ' + scenario, async () => {
    const calls: string[] = [];
    const repository: MoveRepository = {
      async lockCopy(id) {
        calls.push('copy ' + id);
        if (scenario === 'unknown copy') return undefined;
        return { bookId: 'BK', shelfId: scenario === 'replay' ? 'B' : scenario === 'stale' ? 'C' : 'A' };
      },
      async lockShelves(source, destination) {
        calls.push('shelves ' + source + ' ' + destination);
        if (scenario === 'unknown destination') return undefined;
        return { shelfId: destination, capacity: 1, occupied: scenario === 'full' ? 1 : 0 };
      },
      async movePlacement(id, destination) {
        calls.push('write ' + id + ' ' + destination);
      }
    };
    const move = createMoveCopy({
      async run(work) {
        calls.push('uow');
        return work(repository);
      }
    });
    const result = await move('CP-00001', 'A', scenario === 'equal' ? 'A' : 'B');
    const order = scenario === 'equal' ? [] : ['uow', 'copy CP-00001'];
    if (['unknown destination', 'full', 'available'].includes(scenario)) order.push('shelves A B');
    if (scenario === 'available') {
      order.push('write CP-00001 B');
      assert.deepEqual(result, { accepted: true, copy: { copyId: 'CP-00001', shelfId: 'B' } });
    } else {
      const code = {
        equal: 'INVALID_REQUEST',
        'unknown copy': 'COPY_UNKNOWN',
        stale: 'COPY_MOVED',
        replay: 'COPY_MOVED',
        'unknown destination': 'SHELF_UNKNOWN',
        full: 'SHELF_FULL'
      }[scenario];
      assert.deepEqual(result, { accepted: false, code });
    }
    assert.deepEqual(calls, order);
  });
}
