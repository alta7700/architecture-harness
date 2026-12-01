import type { createOrders } from '../../modules/orders/public.ts';
import type { createWarehouse } from '../../modules/warehouse/public.ts';
export function assembleOrders(
  orders: ReturnType<typeof createOrders>,
  warehouse: ReturnType<typeof createWarehouse>
) {
  return orders.createCheckout({ reserveStock: warehouse.reserve });
}
