import { createOrders } from '../modules/orders/public.ts';
import { createWarehouse } from '../modules/warehouse/public.ts';
import { assembleOrders } from './bootstrap/orders.ts';
import { assembleWarehouse } from './bootstrap/warehouse.ts';
export function start(factories = { createOrders, createWarehouse }) {
  const orders = factories.createOrders();
  const warehouse = factories.createWarehouse();
  const handlers = {
    checkout: assembleOrders(orders, warehouse),
    shipment: assembleWarehouse(orders, warehouse)
  };
  return { handlers, warehouse };
}
