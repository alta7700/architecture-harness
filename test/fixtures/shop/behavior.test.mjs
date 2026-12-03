import assert from 'node:assert/strict';
import test from 'node:test';
import { start } from './app/main.ts';
import { createOrders } from './modules/orders/public.ts';
import { createWarehouse } from './modules/warehouse/public.ts';
const items = [
  { sku: 'A', quantity: 2 },
  { sku: 'B', quantity: 1 }
];
test('Orders forwards both lines and propagates refusal', async () => {
  let received;
  const checkout = createOrders().createCheckout({
    reserveStock: async (lines) => {
      received = lines;
      return false;
    }
  });
  assert.equal(await checkout({ id: 'one', items }), 'refused');
  assert.deepEqual(received, items);
});
test('Warehouse preserves stock and reservations on refusal', async () => {
  const w = createWarehouse(),
    before = w.inspect();
  assert.equal(
    await w.reserve([
      { sku: 'A', quantity: 1 },
      { sku: 'B', quantity: 7 }
    ]),
    false
  );
  assert.deepEqual(w.inspect(), before);
});
test('registered handlers use the two original instances', async () => {
  const calls = { orders: 0, warehouse: 0 };
  const { handlers, warehouse } = start({
    createOrders: () => {
      calls.orders++;
      return createOrders();
    },
    createWarehouse: () => {
      calls.warehouse++;
      return createWarehouse();
    }
  });
  assert.equal(await handlers.shipment('one'), 'refused');
  assert.equal(await handlers.checkout({ id: 'one', items }), 'confirmed');
  assert.equal(await handlers.shipment('one'), 'authorized');
  assert.deepEqual(warehouse.inspect(), { reservations: 1, stock: { A: 1, B: 1 } });
  assert.deepEqual(calls, { orders: 1, warehouse: 1 });
});
