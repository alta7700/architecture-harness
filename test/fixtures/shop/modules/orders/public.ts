export interface Line {
  sku: string;
  quantity: number;
}
export interface Request {
  id: string;
  items: Line[];
}
export type ReserveStock = (items: Line[]) => Promise<boolean>;
export function createOrders() {
  const confirmed = new Set<string>();
  return {
    createCheckout({ reserveStock }: { reserveStock: ReserveStock }) {
      return async ({ id, items }: Request) => {
        if (!(await reserveStock(items))) return 'refused';
        confirmed.add(id);
        return 'confirmed';
      };
    },
    authorizeShipment: async (id: string) => confirmed.has(id)
  };
}
