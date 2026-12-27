import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { receiptTrial } from '../../transitions/fixture/receipt/trial.mjs';

const tools = resolve(process.env.HARNESS_GREENFIELD_TOOLS ??
  fileURLToPath(new URL('../../toolchain', import.meta.url)));
const load = (name) => import(pathToFileURL(join(tools, name + '.mjs')));
const { inspectReceiptSources } = await load('receipt-provenance');
const { readSchema } = await load('postgres-schema');
const { readPostgres } = await load('postgres-catalog');
const shared = receiptTrial.recipe.shared;
const allocation = shared.persistedReceipt.allocation;
const inventory = { sites: [{ sql: allocation.sql, location: allocation.site,
  effects: [{ action: 'insert', table: 'public.orders' }] }] };

const base = receiptTrial.sql + `
  ALTER TABLE public.order_attempts DROP CONSTRAINT order_attempts_order_number_fkey,
    ADD COLUMN source bigint NOT NULL DEFAULT 1;
  ALTER TABLE public.orders ADD COLUMN channel bigint NOT NULL DEFAULT 1,
    ADD UNIQUE (channel, order_number);`;
const foreignKey = 'ALTER TABLE public.order_attempts ADD CONSTRAINT receipt_fk FOREIGN KEY ';
const pair = '(source, order_number) REFERENCES public.orders(channel, order_number)';
const simple = foreignKey + pair + ';';
const nullable = 'ALTER TABLE public.order_attempts ALTER COLUMN source DROP NOT NULL;';
const missing = /Unresolved persisted receipt: attempt foreign key to order/;

async function verify(ddl, error) {
  const admin = process.env.HARNESS_POSTGRES_URL;
  assert.match(new URL(admin).pathname, /^\/[a-zA-Z0-9_]+_test$/);
  const execute = (url, ddl) => execFileSync('psql', [url, '-Xqw', '-v', 'ON_ERROR_STOP=1', '-c', ddl]);
  const name = 'harness_receipt_' + randomBytes(6).toString('hex') + '_test';
  const address = new URL(admin);
  address.pathname = '/' + name;
  execute(admin, 'CREATE DATABASE ' + name + ' TEMPLATE template0');
  try {
    execute(address.href, base + ddl);
    const { catalog } = readSchema((query) => readPostgres(address.href, query));
    const result = inspectReceiptSources(shared, catalog, inventory);
    if (error) return await assert.rejects(result, error);
    const plan = await result;
    assert.equal(Object.keys(plan.projections).length, Object.keys(shared.observations).length);
    assert.deepEqual(plan.sites[0].generator,
      { number: 'generated', time: 'generated', returnsNumber: true, returnsTime: true });
  } finally {
    execute(admin, 'DROP DATABASE ' + name);
  }
}

test('the bound number may occupy either position and the column names may differ', async () => {
  await verify(simple);
  await verify(foreignKey + '(order_number, source) REFERENCES public.orders(order_number, channel)');
  await verify(nullable + foreignKey + pair + ' MATCH FULL DEFERRABLE INITIALLY DEFERRED');
});

test('nullable companions and unvalidated NOT NULL leave MATCH SIMPLE incomplete', async () => {
  const orphan = "INSERT INTO public.order_attempts VALUES ('sample', 'PLACED', 42, NULL);";
  await verify(nullable + simple + orphan, missing);
  await verify(nullable + simple + orphan +
    'ALTER TABLE public.order_attempts ADD CONSTRAINT required_source NOT NULL source NOT VALID', missing);
  await verify(nullable + simple + foreignKey.replace('receipt_fk', 'single_ref') +
    '(order_number) REFERENCES public.orders(order_number)');
});

test('position, qualified target and standalone uniqueness must each agree', async () => {
  await verify(foreignKey + '(order_number, source) REFERENCES public.orders(channel, order_number)', missing);
  await verify('CREATE SCHEMA other; CREATE TABLE other.orders (LIKE public.orders INCLUDING ALL);' +
    foreignKey + pair.replace('public.orders', 'other.orders'), missing);
  await verify('ALTER TABLE public.orders DROP CONSTRAINT orders_pkey CASCADE;' + simple,
    /Unresolved persisted receipt: typed unique order and attempt/);
});

test('only active, validated foreign keys supply evidence', async () => {
  await verify(foreignKey + pair + ' NOT VALID', missing);
  await verify(foreignKey + pair + ' NOT ENFORCED', missing);
  const decoy = 'CREATE TABLE public.other_attempts (source bigint NOT NULL, order_number bigint, ' +
    'CONSTRAINT receipt_fk FOREIGN KEY ' + pair + ');';
  await verify(simple + decoy + 'ALTER TABLE public.order_attempts DISABLE TRIGGER ALL', missing);
  await verify(simple + `DO $$
    DECLARE trigger_name name;
    BEGIN
      SELECT t.tgname INTO STRICT trigger_name FROM pg_trigger t JOIN pg_constraint c ON c.oid=t.tgconstraint
        WHERE c.conrelid='public.order_attempts'::regclass AND c.conname='receipt_fk'
        AND t.tgrelid='public.orders'::regclass AND t.tgtype=9;
      EXECUTE format('ALTER TABLE public.orders ENABLE REPLICA TRIGGER %I', trigger_name);
    END $$`, missing);
});
