import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createAcceptCopy,
  type IntakeRepository,
  type StorageUnitOfWork
} from '../../../apps/api/src/modules/storage/application/accept-copy.ts';

for (const scenario of ['unknown book', 'unknown shelf', 'full shelf', 'available shelf'] as const) {
  test('intake with ' + scenario, async () => {
    const calls: string[] = [];
    const repo: IntakeRepository = {
      async lockShelf(shelfId) {
        calls.push('lock ' + shelfId);
        if (scenario === 'unknown shelf') return undefined;
        return { shelfId, capacity: 1, occupied: scenario === 'full shelf' ? 1 : 0 };
      },
      async addCopy(placement) {
        calls.push('insert');
        assert.deepEqual(placement, { bookId: 'B', shelfId: 'S' });
        return { ...placement, copyId: 'CP-42' };
      }
    };
    const uow: StorageUnitOfWork = {
      async run(work) {
        calls.push('enter');
        return work(repo);
      }
    };
    const intake = createAcceptCopy(async (id) => {
      calls.push('lookup ' + id);
      return scenario !== 'unknown book';
    }, uow);
    const outcome = await intake('B', 'S');
    const expectedCalls = scenario === 'unknown book' ? ['lookup B'] : ['lookup B', 'enter', 'lock S'];
    if (scenario === 'available shelf') {
      expectedCalls.push('insert');
      assert.deepEqual(outcome, { accepted: true, copy: { bookId: 'B', shelfId: 'S', copyId: 'CP-42' } });
    } else {
      const code = {
        'unknown book': 'BOOK_UNKNOWN',
        'unknown shelf': 'SHELF_UNKNOWN',
        'full shelf': 'SHELF_FULL'
      }[scenario];
      assert.deepEqual(outcome, { accepted: false, code });
    }
    assert.deepEqual(calls, expectedCalls);
  });
}
