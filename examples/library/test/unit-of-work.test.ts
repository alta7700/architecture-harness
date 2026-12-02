/// <reference lib="es2024.promise" />
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { serve } from '@hono/node-server';
import { chromium } from 'playwright';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { Pool } from 'pg';
import type { PoolClient, QueryResult } from 'pg';
import { createHttpApp } from '../apps/api/src/http.ts';
import { createCatalog } from '../apps/api/src/catalog/public.ts';
import { createStorage } from '../apps/api/src/storage/public.ts';
import { createStorageUnitOfWork } from '../apps/api/src/storage/infrastructure/postgres-unit-of-work.ts';
import { createTransactions } from '../apps/api/src/infrastructure/postgres/transactions.ts';
import type { IntakeRepository } from '../apps/api/src/storage/application/accept-copy.ts';
import { placeCopy } from '../apps/api/src/storage/domain/shelf.ts';

test('a shelf accepts its last place and refuses a full shelf', () => {
  const shelf = { shelfId: 'A', capacity: 8, occupied: 7 };
  assert.deepEqual(placeCopy(shelf, 'book'), { accepted: true, placement: { shelfId: 'A', bookId: 'book' } });
  assert.deepEqual(placeCopy({ ...shelf, occupied: 8 }, 'book'), { accepted: false, code: 'SHELF_FULL' });
});

// Instrument only the connection supplied to the production adapter. Every delegated query runs on PostgreSQL.
type Intercept = (client: PoolClient, statement: string, values?: unknown[]) => Promise<QueryResult>;
function instrument(pool: Pool, intercept: Intercept, released?: (destroy: boolean) => void) {
  return {
    async connect() {
      const client = await pool.connect();
      return new Proxy(client, {
        get(target, key) {
          if (key === 'query') return (sql: string, values?: unknown[]) => intercept(target, sql, values);
          if (key === 'release')
            return (destroy = false) => {
              released?.(destroy);
              target.release(destroy);
            };
          return Reflect.get(target, key);
        }
      });
    }
  };
}

test('Storage transaction guarantees on PostgreSQL', { timeout: 60000 }, async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString);
  const observer = new Pool({ connectionString });
  const commands = new Pool({ connectionString, max: 2 });
  const shelves: string[] = [];
  t.after(async () => {
    try {
      await observer.query('DELETE FROM storage.copies WHERE shelf_id=ANY($1)', [shelves]);
      await observer.query('DELETE FROM storage.shelves WHERE shelf_id=ANY($1)', [shelves]);
    } finally {
      await Promise.all([commands.end(), observer.end()]);
    }
  });
  assert.match((await observer.query('SELECT current_database() AS db')).rows[0].db, /_test$/);
  async function shelf() {
    const id = randomUUID();
    await observer.query('INSERT INTO storage.shelves(shelf_id,name,capacity) VALUES($1,$1,1)', [id]);
    shelves.push(id);
    return id;
  }
  async function copies(id: string) {
    return (await observer.query('SELECT id FROM storage.copies WHERE shelf_id=$1', [id])).rows.length;
  }
  function app(connectionProvider: { connect(): Promise<PoolClient> }) {
    const catalog = createCatalog(observer);
    return createHttpApp({
      catalog,
      storage: createStorage(observer, createTransactions(connectionProvider), catalog.containsBook)
    });
  }
  function intake(http: ReturnType<typeof app>, shelfId: string) {
    return Promise.resolve(
      http.request('/v1/copies', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookId: 'BK-101', shelfId })
      })
    );
  }

  for (const mode of ['production', 'escaped connection', 'early commit'] as const) {
    await t.test('rollback after insert — ' + mode, async () => {
      const id = await shelf();
      let inserted = false;
      const http = app(
        instrument(commands, async (client, sql, values) => {
          // The escaped repository also reads on its own connection, so its lock is outside the command.
          const isRepository = sql.startsWith('SELECT') || sql.startsWith('INSERT');
          const target = mode === 'escaped connection' && isRepository ? observer : client;
          const result = await target.query(sql, values);
          if (sql.startsWith('INSERT')) {
            inserted = true;
            if (mode === 'early commit') await client.query('COMMIT');
            throw new Error('injected failure after insert');
          }
          return result;
        })
      );
      assert.equal((await intake(http, id)).status, 500);
      assert.ok(inserted);
      const verifyRollback = async () => assert.equal(await copies(id), 0, 'write escaped rollback');
      if (mode === 'production') await verifyRollback();
      else await assert.rejects(verifyRollback(), /write escaped rollback/);
    });
  }

  await t.test('a refusal rolls back staged work and invalidates the repository', async () => {
    const id = await shelf();
    let retained!: IntakeRepository;
    const refusal = await createStorageUnitOfWork(createTransactions(commands)).run(async (repository) => {
      retained = repository;
      await repository.addCopy({ shelfId: id, bookId: 'BK-101' });
      return { accepted: false };
    });
    assert.equal(refusal.accepted, false);
    await assert.rejects(retained.addCopy({ shelfId: id, bookId: 'BK-101' }), /outside its Unit of Work/);
    assert.equal(await copies(id), 0);
  });

  for (const loseAcknowledgement of [false, true]) {
    await t.test(
      loseAcknowledgement
        ? 'lost acknowledgement after real commit'
        : 'success waits for commit acknowledgement',
      async () => {
        const id = await shelf();
        const committed = Promise.withResolvers<void>();
        const acknowledge = Promise.withResolvers<void>();
        const releases: boolean[] = [];
        let commits = 0;
        const http = app(
          instrument(
            commands,
            async (client, sql, values) => {
              const result = await client.query(sql, values);
              if (sql === 'COMMIT') {
                commits++;
                committed.resolve();
                await acknowledge.promise;
                if (loseAcknowledgement) throw new Error('lost acknowledgement');
              }
              return result;
            },
            (destroy) => releases.push(destroy)
          )
        );
        let responded = false;
        const pending = intake(http, id).then((response) => {
          responded = true;
          return response;
        });
        try {
          await Promise.race([
            committed.promise,
            pending.then(() => {
              throw Error('response preceded commit');
            })
          ]);
          assert.equal(await copies(id), 1);
          assert.equal(responded, false);
          assert.deepEqual(releases, []);
        } finally {
          acknowledge.resolve();
        }
        const response = await pending;
        assert.equal(response.status, loseAcknowledgement ? 500 : 201);
        if (loseAcknowledgement) assert.deepEqual(await response.json(), { code: 'SERVICE_UNAVAILABLE' });
        assert.deepEqual(releases, [loseAcknowledgement]);
        assert.equal(commits, 1);
        assert.equal(await copies(id), 1);
      }
    );
  }

  await t.test('Chromium rereads the selected destination after lost acknowledgement', async () => {
    const inserted: number[] = [];
    let posts = 0;
    const http = app(
      instrument(commands, async (client, sql, values) => {
        const result = await client.query(sql, values);
        if (sql.startsWith('INSERT')) inserted.push(result.rows[0].id);
        if (sql === 'COMMIT') {
          posts++;
          throw new Error('test lost the commit acknowledgement');
        }
        return result;
      })
    );
    const server = serve({ fetch: http.fetch, hostname: '127.0.0.1', port: 0 });
    await once(server, 'listening');
    try {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await page.goto('http://127.0.0.1:' + address.port);
        for (let i = 0; i < 2; i++) {
          await page.getByRole('button', { name: 'Принять экземпляр' }).click();
          const dialog = page.getByRole('dialog');
          await dialog.getByLabel('Полка').selectOption('B-02');
          const refresh = page.waitForResponse(
            (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/v1/shelves/B-02'
          );
          await dialog.getByRole('button', { name: 'Принять', exact: true }).click();
          assert.equal((await refresh).status(), 200);
          await page.getByText(/Приём не подтверждён/).waitFor();
          await page.getByText('CP-' + String(inserted[i]).padStart(5, '0'), { exact: true }).waitFor();
          assert.equal(posts, i + 1);
        }
      } finally {
        await browser.close();
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      await observer.query('DELETE FROM storage.copies WHERE id = ANY($1::integer[])', [inserted]);
    }
  });

  await t.test(
    'reload after a committed intake preserves the destination until a fresh read succeeds',
    async (t) => {
      const id = await shelf();
      await observer.query('UPDATE storage.shelves SET capacity=2 WHERE shelf_id=$1', [id]);
      const committed = Promise.withResolvers<void>(),
        ack = Promise.withResolvers<void>();
      const http = app(
        instrument(commands, async (client, sql, values) => {
          const result = await client.query(sql, values);
          if (sql === 'COMMIT') {
            committed.resolve();
            await ack.promise;
          }
          return result;
        })
      );
      const server = serve({ fetch: http.fetch, hostname: '127.0.0.1', port: 0 });
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const browser = await chromium.launch();
      const page = await browser.newPage();
      const reading = Promise.withResolvers<void>(),
        failRead = Promise.withResolvers<void>();
      t.after(async () => {
        ack.resolve();
        failRead.resolve();
        await browser.close();
        await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      });
      let requests = 0;
      page.on('request', (req) => {
        if (req.method() === 'POST' && new URL(req.url()).pathname === '/v1/copies') requests++;
      });
      await page.goto('http://127.0.0.1:' + address.port + '/?shelf=' + id);
      await page.getByText('На этой полке пока нет экземпляров.').waitFor();
      const dialog = page.getByRole('dialog');
      const open = () => page.getByRole('button', { name: 'Принять экземпляр' }).click();
      const submit = dialog.getByRole('button', { name: 'Принять', exact: true });
      await open();
      await submit.click();
      await committed.promise;
      assert.equal(await copies(id), 1);
      await page.route(
        '**/v1/shelves/' + id,
        async (route) => {
          reading.resolve();
          await failRead.promise;
          await route.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } });
        },
        { times: 1 }
      );
      await page.reload();
      await reading.promise;
      await open();
      assert.ok(await submit.isDisabled());
      await dialog.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
      await dialog.getByRole('button', { name: 'Закрыть' }).click();
      failRead.resolve();
      await page.getByText(/Не удалось загрузить полку/).waitFor();
      await open();
      assert.ok(await submit.isDisabled());
      await dialog.getByRole('button', { name: 'Закрыть' }).click();
      assert.equal(requests, 1);
      assert.equal(await copies(id), 1);
      ack.resolve();
      await page.getByRole('button', { name: 'Повторить' }).click();
      await page.getByText('1 из 2 мест').waitFor();
      await open();
      assert.ok(await submit.isEnabled());
      await submit.click();
      await page.getByText('2 из 2 мест').waitFor();
      assert.equal(requests, 2);
      assert.equal(await copies(id), 2);
    }
  );

  await t.test('two public intakes contend on the final shelf place', async () => {
    const id = await shelf();
    const holding = Promise.withResolvers<number>();
    const competing = Promise.withResolvers<number>();
    const release = Promise.withResolvers<void>();
    function contender(first: boolean) {
      return app(
        instrument(commands, async (client, sql, values) => {
          if (!sql.includes('FOR UPDATE')) return client.query(sql, values);
          const pid = Number((await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
          if (!first) competing.resolve(pid);
          const result = await client.query(sql, values);
          if (first) {
            holding.resolve(pid);
            await release.promise;
          }
          return result;
        })
      );
    }
    const first = intake(contender(true), id);
    const holder = await Promise.race([
      holding.promise,
      first.then(() => {
        throw Error('first request did not hold lock');
      })
    ]);
    const second = intake(contender(false), id);
    try {
      const waiter = await Promise.race([
        competing.promise,
        second.then(() => {
          throw Error('second request did not attempt lock');
        })
      ]);
      assert.notEqual(holder, waiter);
      const deadline = Date.now() + 5000;
      while (true) {
        const blocked = await observer.query(
          'SELECT $1::integer=ANY(pg_blocking_pids($2::integer)) AS waiting',
          [holder, waiter]
        );
        if (blocked.rows[0].waiting) break;
        assert.ok(Date.now() < deadline, 'expected second intake to wait on first session');
        await delay(10);
      }
    } finally {
      release.resolve();
      await Promise.allSettled([first, second]);
    }
    assert.equal((await first).status, 201);
    const refused = await second;
    assert.equal(refused.status, 409);
    assert.deepEqual(await refused.json(), { code: 'SHELF_FULL' });
    assert.equal(await copies(id), 1);
  });
});
