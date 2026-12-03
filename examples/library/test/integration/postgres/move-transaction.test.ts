import assert from 'node:assert/strict';
import test from 'node:test';
import { appOnConnection, instrument } from '../../support/instrument.ts';
import { move, moveFixture } from '../../support/move.ts';

for (const mode of ['success', 'rollback', 'lost acknowledgement'] as const) {
  test(`move transaction — ${mode}`, async (t) => {
    const db = await moveFixture(t);
    const source = await db.shelf(4),
      destination = await db.shelf(3);
    const chosen = await db.accept(source),
      sibling = await db.accept(source),
      unrelated = await db.accept(destination, 'BK-102');
    const before = [chosen, sibling, unrelated];
    await db.placements([source, destination], before);
    const statements: string[] = [],
      releases: boolean[] = [];
    const app = appOnConnection(
      db.pool,
      instrument(
        db.commandPool(1),
        async (client, sql, values) => {
          const result = await client.query(sql, values);
          statements.push(result.command);
          if (result.command === 'UPDATE') {
            assert.equal(result.rowCount, 1);
            if (mode === 'rollback') throw new Error('test fault after the placement update');
          }
          if (result.command === 'COMMIT' && mode === 'lost acknowledgement')
            throw new Error('test fault after PostgreSQL committed');
          return result;
        },
        (destroy) => releases.push(destroy)
      )
    );
    const response = await move(app, chosen.copyId, source, destination);
    assert.equal(response.status, mode === 'success' ? 200 : 500);
    assert.deepEqual(
      await response.json(),
      mode === 'success' ? { copyId: chosen.copyId, shelfId: destination } : { code: 'SERVICE_UNAVAILABLE' }
    );
    assert.deepEqual(
      statements.filter((s) => ['BEGIN', 'UPDATE', 'ROLLBACK', 'COMMIT'].includes(s)),
      ['BEGIN', 'UPDATE', mode === 'rollback' ? 'ROLLBACK' : 'COMMIT']
    );
    assert.deepEqual(releases, [mode === 'lost acknowledgement']);
    await db.placements(
      [source, destination],
      mode === 'rollback' ? before : [{ ...chosen, shelfId: destination }, sibling, unrelated]
    );
  });
}

test('a full destination preserves every original placement', async (t) => {
  const db = await moveFixture(t);
  const source = await db.shelf(3),
    destination = await db.shelf(1);
  const chosen = await db.accept(source),
    sibling = await db.accept(source),
    unrelated = await db.accept(destination, 'BK-102');
  const before = [chosen, sibling, unrelated];
  await db.placements([source, destination], before);
  const response = await move(db.app, chosen.copyId, source, destination);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { code: 'SHELF_FULL' });
  await db.placements([source, destination], before);
});
