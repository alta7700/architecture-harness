import { readFileSync } from 'node:fs';

const api = 'apps/api/src/';
const bootstrap = api + 'app/bootstrap/order.ts';
const owners = {
  Orders: ['public.order_attempts', 'public.orders'],
  Customers: ['public.customer_orders'],
  Delivery: ['public.deliveries'],
  Catalog: ['public.item_prices', 'public.item_stops']
};
const sources = {};
const source = (path) => {
  sources[api + path] = readFileSync(new URL(path, import.meta.url), 'utf8');
  return api + path;
};
source('app/bootstrap/order.ts');
function participant(owner, operation, factory, repository, access) {
  const dir = 'modules/' + owner.toLowerCase() + '/';
  return {
    owner,
    operation,
    entry: source(dir + 'public.ts') + '#' + factory,
    repository: source(dir + 'repository.ts') + '#' + repository,
    ...(access === 'read' ? { access, reads: owners[owner] } : { writes: owners[owner] })
  };
}
const orders = participant('Orders', 'claim', 'bindAttempts', 'attemptRepository');
const catalog = participant('Catalog', 'quote', 'bindQuote', 'catalogRepository', 'read');
const customers = participant('Customers', 'recordCustomer', 'bindCustomer', 'customerRepository');
const delivery = participant('Delivery', 'scheduleDelivery', 'bindDelivery', 'deliveryRepository');
const participants = [orders, catalog, customers, delivery];
function site(actor, statement) {
  const file = actor.repository.split('#')[0];
  const lines = sources[file].split('\n');
  const matches = lines.flatMap((line, i) => (line.includes(statement) ? [i] : []));
  if (matches.length !== 1) throw Error('Expected exactly one fixture site for ' + statement);
  const at = matches[0];
  if (lines[at].includes('sql.query(')) return file + ':' + (at + 1);
  if (at > 0 && lines[at - 1].trimEnd().endsWith('sql.query(')) return file + ':' + at;
  throw Error('Expected SQL literal at its bound query call: ' + statement);
}
const claim =
  "INSERT INTO public.order_attempts (attempt_key, outcome) VALUES ($1, 'PENDING') ON CONFLICT DO NOTHING";
const lookup =
  'SELECT attempt_key, outcome, receipt FROM public.order_attempts WHERE attempt_key = $1 FOR UPDATE';
const price = 'SELECT price FROM public.item_prices WHERE item = $1 FOR SHARE';
const stop = 'SELECT stopped FROM public.item_stops WHERE item = $1 FOR SHARE';
const command = {
  owner: 'Orders',
  operation: 'place',
  store: 'orders',
  isolation: 'read committed',
  entry: bootstrap + '#bindOrders',
  useCase: orders.entry.split('#')[0] + '#createOrders',
  adapter: bootstrap + '#bindOrderUnitOfWork',
  transactions: api + 'infrastructure/postgres/transactions.ts#createTransactions',
  preconditions: owners.Catalog,
  participants
};
const [attempts, orderRows] = owners.Orders;
const [customerRows] = owners.Customers;
const [deliveries] = owners.Delivery;
const [prices, stops] = owners.Catalog;
const empty = { [attempts]: [], [orderRows]: [], [customerRows]: [], [deliveries]: [] };
const item = 'item-1';
function completed(...keys) {
  return {
    [attempts]: keys.map((attempt_key) => ({
      attempt_key,
      outcome: 'PLACED',
      receipt: 'order-' + attempt_key
    })),
    [orderRows]: keys.map((attempt_key) => ({ attempt_key, price: 250 })),
    [customerRows]: keys.map((attempt_key) => ({ attempt_key })),
    [deliveries]: keys.map((attempt_key) => ({ attempt_key }))
  };
}
function closed(key) {
  return { ...empty, [attempts]: [{ attempt_key: key, outcome: 'CLOSED', receipt: null }] };
}
const placed = (key) => ({ status: 'PLACED', receipt: 'order-' + key });
const priceChanged = { status: 'PRICE_CHANGED' };
const itemStopped = { status: 'ITEM_STOPPED' };
const replayClosed = { status: 'ATTEMPT_CLOSED' };
function success(id, key) {
  return {
    id,
    kind: 'success',
    arguments: [key, item, 250],
    result: placed(key),
    replayResult: placed(key),
    state: completed(key),
    participants: participants.map((p) => p.owner)
  };
}
const first = 'attempt-a',
  second = 'attempt-b',
  stale = 'attempt-c';
function conflict(at, sql, refusal) {
  return {
    at,
    sql,
    owner: 'Catalog',
    operation: 'quote',
    site: site(catalog, at),
    branch: 'placed',
    values: [item],
    commandFirst: { result: placed(first), state: completed(first) },
    contenderFirst: { result: refusal, state: closed(first) }
  };
}
const recipe = {
  reset: `TRUNCATE public.order_attempts, public.orders, public.customer_orders, public.deliveries, public.item_prices, public.item_stops;
INSERT INTO public.item_prices VALUES ('item-1', 250);
INSERT INTO public.item_stops VALUES ('item-1', FALSE)`,
  shared: {
    empty,
    unknownResult: { status: 'UNKNOWN' },
    recovery: {
      table: attempts,
      argumentIndex: 0,
      parameterIndex: 0,
      rowField: 'attempt_key', terminalColumns: ['outcome','receipt'],
      claim: {
        owner: 'Orders',
        site: site(orders, claim),
        sql: claim,
        keyColumn: 'attempt_key',
        parameterIndex: 0,
        lookupSite: site(orders, lookup)
      }
    },
    recoveryRead: lookup,
    late: {
      claim: ['late'],
      lock: ['late'],
      finish: ['late', 'CLOSED', null],
      save: ['late', 250],
      quote: [item],
      recordCustomer: ['late'],
      scheduleDelivery: ['late']
    },
    observations: {
      [attempts]: 'SELECT attempt_key, outcome, receipt FROM public.order_attempts ORDER BY attempt_key',
      [orderRows]: 'SELECT attempt_key, price FROM public.orders ORDER BY attempt_key',
      [customerRows]: 'SELECT attempt_key FROM public.customer_orders ORDER BY attempt_key',
      [deliveries]: 'SELECT attempt_key FROM public.deliveries ORDER BY attempt_key'
    },
    branches: [
      success('placed', first),
      success('another-attempt', second),
      {
        id: 'stale-price',
        kind: 'refusal',
        arguments: [stale, item, 200],
        result: priceChanged,
        replayResult: replayClosed,
        state: closed(stale),
        participants: ['Orders', 'Catalog']
      }
    ],
    conflicts: {
      [prices]: conflict(price, 'UPDATE public.item_prices SET price = 300 WHERE item = $1', priceChanged),
      [stops]: conflict(stop, 'UPDATE public.item_stops SET stopped = TRUE WHERE item = $1', itemStopped)
    },
    compatibleReaders: { first: 'placed', second: 'another-attempt', state: completed(first, second) }
  }
};
const sql = `CREATE TABLE public.order_attempts (attempt_key text PRIMARY KEY, outcome text NOT NULL, receipt text UNIQUE);
CREATE TABLE public.orders (attempt_key text PRIMARY KEY, price integer NOT NULL);
CREATE TABLE public.customer_orders (attempt_key text PRIMARY KEY);
CREATE TABLE public.deliveries (attempt_key text PRIMARY KEY);
CREATE TABLE public.item_prices (item text PRIMARY KEY, price integer NOT NULL);
CREATE TABLE public.item_stops (item text PRIMARY KEY, stopped boolean NOT NULL);`;

const grantPlan = [
  ['probe', attempts, 'INSERT', ['attempt_key', 'outcome'], 'columns'],
  ['probe', attempts, 'SELECT', ['attempt_key', 'outcome', 'receipt']],
  ['probe', attempts, 'UPDATE', ['outcome', 'receipt'], 'columns'],
  ['probe', orderRows, 'INSERT', ['attempt_key', 'price']],
  ['probe', customerRows, 'INSERT', ['attempt_key']],
  ['probe', deliveries, 'INSERT', ['attempt_key']],
  ['probe', prices, 'SELECT', ['item', 'price']],
  ['probe', stops, 'SELECT', ['item', 'stopped']],
  ['probe', prices, 'UPDATE', ['price'], 'columns'],
  ['probe', stops, 'UPDATE', ['stopped'], 'columns'],
  ['probe_reader', attempts, 'SELECT', ['attempt_key', 'outcome', 'receipt']],
  ['probe_reader', orderRows, 'SELECT', ['attempt_key', 'price']],
  ['probe_reader', customerRows, 'SELECT', ['attempt_key']],
  ['probe_reader', deliveries, 'SELECT', ['attempt_key']]
];
const grants = grantPlan
  .map(
    ([role, table, privilege, columns, scope]) =>
      'GRANT ' +
      privilege +
      (scope === 'columns' ? ' (' + columns.join(', ') + ')' : '') +
      ' ON ' +
      table +
      ' TO ' +
      role +
      ';'
  )
  .join('\n');
const expectedPrivileges = grantPlan.flatMap(([role, table, privilege, columns, scope]) =>
  [
    ...(scope === 'columns' ? [] : ['table:' + table]),
    ...columns.map((col) => 'column:' + table + '.' + col)
  ].map((object) => ({ role, object, privilege }))
);
export const order = {
  command,
  recipe,
  sources,
  sql,
  grants,
  expectedPrivileges,
  publicEntries: Object.fromEntries(participants.map((p) => [p.owner, [p.entry.split('#')[0]]])),
  owners: Object.fromEntries(
    Object.entries(owners).flatMap(([owner, tables]) => tables.map((table) => [table, [owner]]))
  )
};
