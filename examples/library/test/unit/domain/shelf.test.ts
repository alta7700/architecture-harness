import assert from 'node:assert/strict';
import test from 'node:test';
import { placeCopy } from '../../../apps/api/src/modules/storage/domain/shelf.ts';

test('a shelf accepts its last place and refuses a full shelf', () => {
  const shelf = { shelfId: 'A', capacity: 8, occupied: 7 };
  assert.deepEqual(placeCopy(shelf, 'book'), { accepted: true, placement: { shelfId: 'A', bookId: 'book' } });
  assert.deepEqual(placeCopy({ ...shelf, occupied: 8 }, 'book'), { accepted: false, code: 'SHELF_FULL' });
});
