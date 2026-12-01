import type { createOrders } from '../../modules/orders/public.ts';
import type { createWarehouse } from '../../modules/warehouse/public.ts';
export function assembleWarehouse(
  orders: ReturnType<typeof createOrders>,
  warehouse: ReturnType<typeof createWarehouse>
) {
  return warehouse.createShipment({ authorizeShipment: orders.authorizeShipment });
}
