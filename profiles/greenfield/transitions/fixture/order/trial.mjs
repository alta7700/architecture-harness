import { order } from './order.mjs';

// Catalog already owns books in the accepted library. Only the new trial's
// bindings and source paths are projected into a separate quote context.
function project(value) {
  if (typeof value === 'string') {
    if (value === 'Catalog') return 'QuoteCatalog';
    return value.replaceAll('modules/catalog/', 'modules/quotecatalog/');
  }
  if (Array.isArray(value)) return value.map(project);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [project(k), project(v)]));
  return value;
}

export const orderTrial = {
  ...project(order),
  change: 'place-order',
  adoption: 'order-rehearsal',
  assembly: 'OrderAssembly',
  migrationNames: ['002-order-attempts', '003-order-items'],
  secondMigration: 'CREATE TABLE public.item_prices',
  obligation: {
    capability: 'order-placement',
    id: 'place-order-once',
    title: 'Place an order using its durable attempt',
    purpose: 'Place an order against a current price and recover its final outcome.',
    requirement:
      'Orders SHALL commit one order per placed attempt and preserve the original closed attempt on retry.',
    scenario: 'A stale price closes the attempt',
    when: 'the current price differs from the submitted price',
    then: 'the caller sees PRICE_CHANGED, a retry sees ATTEMPT_CLOSED, and no order is written.'
  }
};
