/// <reference lib="es2024.promise" />
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { Pool } from 'pg';
import { appOnConnection, instrument } from '../../support/instrument.ts';
import { intake, move, moveFixture, type Placement } from '../../support/move.ts';
import { witness } from '../../support/witness.ts';

type Lock = { pid: number; sql: string; values: unknown[] };
type Fixture = Awaited<ReturnType<typeof moveFixture>>;
type Match = (sql: string, values: unknown[]) => boolean;

const locks = (table: string, sql: string) =>
  new RegExp(`\\bFROM\\s+storage\\.${table}\\b`, 'i').test(sql) &&
  /\bFOR\s+(?:NO KEY\s+)?UPDATE\b/i.test(sql);
const locksShelf =
  (id: string): Match =>
  (sql, values) =>
    locks('shelves', sql) && values.flat(Infinity).includes(id);
const countsOrWrites = /COUNT\s*\(|\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+storage\.copies\b/i;

function contender(db: Fixture, matches: Match, pauseAfterLock?: Promise<void>) {
  const milestone = Promise.withResolvers<Lock>();
  const app = appOnConnection(
    db.pool,
    instrument(db.commandPool(1), async (client, sql, values = []) => {
      if (matches(sql, values) || countsOrWrites.test(sql)) {
        const { pid } = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0];
        const event = { pid, sql, values };
        if (pauseAfterLock && matches(sql, values)) {
          const result = await client.query(sql, values);
          milestone.resolve(event);
          await pauseAfterLock;
          return result;
        }
        milestone.resolve(event);
      }
      return client.query(sql, values);
    })
  );
  async function lock(request: Promise<Response>) {
    const observed = await witness(
      Promise.race([
        milestone.promise,
        request.then((r) => {
          throw Error(`Request returned ${r.status} without its expected explicit lock`);
        })
      ]),
      'the explicit lock before counting or writing'
    );
    assert.ok(
      matches(observed.sql, observed.values),
      `expected explicit lock before count or placement write; observed ${observed.sql}`
    );
    assert.ok(
      !countsOrWrites.test(observed.sql),
      'the lock must precede the statement that counts or writes'
    );
    return observed;
  }
  return { app, lock };
}

async function observeWait(t: TestContext, pool: Pool, holder: number, waiter: Lock) {
  assert.notEqual(waiter.pid, holder);
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    // A queued row-lock request can itself block the next waiter on the same row.
    const observed = await pool.query<{ query: string; waiting: boolean; direct: number[] }>(
      `
      WITH RECURSIVE blockers(pid) AS (
        SELECT unnest(pg_blocking_pids($2::integer)) UNION
        SELECT unnest(pg_blocking_pids(blockers.pid)) FROM blockers
      )
      SELECT query, wait_event_type='Lock' AND EXISTS (SELECT FROM blockers WHERE pid=$1) AS waiting,
        pg_blocking_pids(pid) AS direct FROM pg_stat_activity WHERE pid=$2`,
      [holder, waiter.pid]
    );
    const state = observed.rows[0];
    if (state?.waiting && state.query === waiter.sql) {
      t.diagnostic(
        JSON.stringify({
          holder,
          waiter: waiter.pid,
          directBlockers: state.direct,
          sql: waiter.sql,
          values: waiter.values
        })
      );
      return;
    }
    await delay(10);
  }
  assert.fail(
    'PostgreSQL never witnessed the waiter on its explicit lock with the expected blocking backend'
  );
}

for (const race of ['move then move', 'move then intake', 'intake then move'] as const) {
  test(`last destination place — ${race}`, { timeout: 30000 }, async (t) => {
    const db = await moveFixture(t);
    const sourceA = await db.shelf(4),
      sourceB = await db.shelf(3),
      destination = await db.shelf(2);
    const firstCopy = await db.accept(sourceA),
      sibling = await db.accept(sourceA),
      secondCopy = await db.accept(sourceB);
    const resident = await db.accept(destination, 'BK-102');
    const before = [firstCopy, sibling, secondCopy, resident],
      shelves = [sourceA, sourceB, destination];
    await db.placements(shelves, before);
    const release = Promise.withResolvers<void>();
    const first = contender(db, locksShelf(destination), release.promise),
      second = contender(db, locksShelf(destination));
    const firstRequest =
      race === 'intake then move'
        ? intake(first.app, 'BK-103', destination)
        : move(first.app, firstCopy.copyId, sourceA, destination);
    let secondRequest: Promise<Response> | undefined;
    try {
      const holder = await first.lock(firstRequest);
      secondRequest =
        race === 'move then intake'
          ? intake(second.app, 'BK-103', destination)
          : move(second.app, secondCopy.copyId, sourceB, destination);
      const waiter = await second.lock(secondRequest);
      const overlap = holder.values.flat(Infinity).filter((id) => waiter.values.flat(Infinity).includes(id));
      assert.deepEqual(overlap, [destination], 'only the destination is in both shelf lock requests');
      t.diagnostic(JSON.stringify({ destination, holderSql: holder.sql, holderValues: holder.values }));
      await observeWait(t, db.pool, holder.pid, waiter);
    } finally {
      release.resolve();
      await Promise.allSettled([firstRequest, secondRequest]);
    }
    assert.ok(secondRequest);
    const winner = await firstRequest,
      loser = await secondRequest;
    assert.equal(loser.status, 409);
    assert.deepEqual(await loser.json(), { code: 'SHELF_FULL' });
    if (race === 'intake then move') {
      assert.equal(winner.status, 201);
      const copy = (await winner.json()) as Placement;
      assert.match(copy.copyId, /^CP-\d+$/);
      assert.ok(!before.some((row) => row.copyId === copy.copyId));
      assert.deepEqual(copy, { copyId: copy.copyId, bookId: 'BK-103', shelfId: destination });
      await db.placements(shelves, [...before, copy]);
    } else {
      assert.equal(winner.status, 200);
      assert.deepEqual(await winner.json(), { copyId: firstCopy.copyId, shelfId: destination });
      await db.placements(shelves, [{ ...firstCopy, shelfId: destination }, sibling, secondCopy, resident]);
    }
  });
}

test('two librarians move the same copy from its observed source', { timeout: 30000 }, async (t) => {
  const db = await moveFixture(t);
  const source = await db.shelf(3),
    left = await db.shelf(1),
    right = await db.shelf(1);
  const selected = await db.accept(source),
    sibling = await db.accept(source);
  await db.placements([source, left, right], [selected, sibling]);
  const release = Promise.withResolvers<void>();
  const copyLock: Match = (sql) => locks('copies', sql);
  const first = contender(db, copyLock, release.promise),
    second = contender(db, copyLock);
  const leaving = move(first.app, selected.copyId, source, left);
  let stale: Promise<Response> | undefined;
  try {
    const holder = await first.lock(leaving);
    stale = move(second.app, selected.copyId, source, right);
    await observeWait(t, db.pool, holder.pid, await second.lock(stale));
  } finally {
    release.resolve();
    await Promise.allSettled([leaving, stale]);
  }
  assert.ok(stale);
  assert.equal((await leaving).status, 200);
  assert.deepEqual(await (await leaving).json(), { copyId: selected.copyId, shelfId: left });
  assert.equal((await stale).status, 409);
  assert.deepEqual(await (await stale).json(), { code: 'COPY_MOVED' });
  await db.placements([source, left, right], [{ ...selected, shelfId: left }, sibling]);
});

test('opposite moves both wait on the lower shelf before either locks the higher one', {
  timeout: 30000
}, async (t) => {
  const db = await moveFixture(t);
  const [low, high] = [await db.shelf(4), await db.shelf(4)].sort();
  const left = await db.accept(low),
    right = await db.accept(high, 'BK-102'),
    sibling = await db.accept(low);
  await db.placements([low, high], [left, right, sibling]);
  const guard = await db.pool.connect();
  const asc = contender(db, locksShelf(low)),
    desc = contender(db, locksShelf(low));
  let forward: Promise<Response> | undefined, reverse: Promise<Response> | undefined;
  try {
    await guard.query('BEGIN');
    const holder = Number((await guard.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
    await guard.query('SELECT shelf_id FROM storage.shelves WHERE shelf_id=$1 FOR UPDATE', [low]);
    reverse = move(desc.app, right.copyId, high, low);
    const descending = await desc.lock(reverse);
    await observeWait(t, db.pool, holder, descending);
    forward = move(asc.app, left.copyId, low, high);
    const ascending = await asc.lock(forward);
    assert.notEqual(ascending.pid, descending.pid);
    await observeWait(t, db.pool, holder, ascending);
    // Incoming direction high→low must not have locked high before waiting on low.
    const free = await db.pool.query(
      'SELECT shelf_id FROM storage.shelves WHERE shelf_id=$1 FOR UPDATE NOWAIT',
      [high]
    );
    assert.equal(free.rowCount, 1);
  } finally {
    try {
      await guard.query('ROLLBACK');
    } finally {
      guard.release();
    }
    await Promise.allSettled([forward, reverse]);
  }
  assert.equal((await forward).status, 200);
  assert.equal((await reverse).status, 200);
  assert.deepEqual(await (await forward).json(), { copyId: left.copyId, shelfId: high });
  assert.deepEqual(await (await reverse).json(), { copyId: right.copyId, shelfId: low });
  await db.placements([low, high], [{ ...left, shelfId: high }, { ...right, shelfId: low }, sibling]);
});
