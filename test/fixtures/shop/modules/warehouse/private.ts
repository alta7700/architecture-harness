export interface Line {
  sku: string;
  quantity: number;
}
export interface Label {
  text: string;
}
export function reserve(items: Line[], stock: Map<string, number>) {
  const required = new Map<string, number>();
  for (const { sku, quantity } of items) required.set(sku, (required.get(sku) ?? 0) + quantity);
  for (const [sku, quantity] of required) if ((stock.get(sku) ?? 0) < quantity) return false;
  for (const [sku, quantity] of required) stock.set(sku, stock.get(sku)! - quantity);
  return true;
}
export function createWarehouse() {
  const stock = new Map([
    ['A', 3],
    ['B', 2]
  ]);
  let reservations = 0;
  return {
    reserve: async (items: Line[]) => {
      const ok = reserve(items, stock);
      if (ok) reservations++;
      return ok;
    },
    inspect: () => ({ stock: Object.fromEntries(stock), reservations }),
    createShipment:
      ({ authorizeShipment }: { authorizeShipment: (id: string) => Promise<boolean> }) =>
      async (id: string) =>
        (await authorizeShipment(id)) ? 'authorized' : 'refused'
  };
}
