import { orderTrial } from './fixture/order/trial.mjs';
import { compositeReceiptTrial } from './fixture/receipt/trial.mjs';

export const literalTrial = structuredClone(orderTrial);
const publicFile = 'apps/api/src/modules/orders/public.ts';
const bootstrap = 'apps/api/src/app/bootstrap/order.ts';
// The application deliberately uses "runId" as a literal business field.
literalTrial.sources[publicFile] = literalTrial.sources[publicFile]
  .replace('receipt?: string', 'runId?: string')
  .replace('receipt: attempt.receipt', 'runId: attempt.receipt')
  .replace("return { status: 'PLACED', receipt };", "return { status: 'PLACED', runId: receipt };");
function literal(value) {
  if (!value || typeof value !== 'object') return;
  if (value.status === 'PLACED' && typeof value.receipt === 'string') {
    value.runId = value.receipt;
    delete value.receipt;
  }
  for (const child of Object.values(value)) literal(child);
}
literal(literalTrial.recipe.shared);

export const mixedTrial = structuredClone(compositeReceiptTrial);
mixedTrial.sources[publicFile] += `
export function createLiteralOrders(uow: OrderUnitOfWork) {
  return {
    async record(key: string, amount: number): Promise<OrderResult> {
      try {
        return await uow.run(async (ports) => {
          await ports.claim(key);
          const prior = await ports.lock(key);
          if (prior.outcome === 'PLACED') return { status: 'RECORDED' };
          if (prior.outcome === 'CLOSED') return { status: 'ALREADY_CLOSED' };
          if (amount <= 0) {
            await ports.finish(key, 'CLOSED', null);
            return { status: 'INVALID' };
          }
          const order = await ports.save(amount);
          await ports.recordCustomer(order.order_number);
          await ports.scheduleDelivery(order.order_number);
          await ports.finish(key, 'PLACED', order.order_number);
          return { status: 'RECORDED' };
        });
      } catch {
        return { status: 'UNKNOWN' };
      }
    }
  };
}
`;
mixedTrial.sources[bootstrap] = mixedTrial.sources[bootstrap]
  .replace('bindAttempts, createOrders,', 'bindAttempts, createLiteralOrders, createOrders,') +
  '\nexport function bindLiteralOrders(transactions: Transactions) {\n' +
  '  return createLiteralOrders(bindOrderUnitOfWork(transactions));\n}\n';

const command = structuredClone(mixedTrial.command);
command.operation = 'record';
command.entry = bootstrap + '#bindLiteralOrders';
command.useCase = publicFile + '#createLiteralOrders';
command.participants = command.participants.filter((p) => p.access !== 'read');
command.preconditions = [];
const recipe = structuredClone(mixedTrial.recipe);
const shared = recipe.shared;
delete shared.persistedReceipt;
delete shared.compatibleReaders;
shared.conflicts = {};
shared.observations['public.orders'] = 'SELECT order_number::text AS order_number, status, amount FROM public.orders ORDER BY order_number';
const empty = shared.empty;
const attemptRow = (attempt_key, outcome, order_number) => ({ attempt_key, outcome, order_number });
shared.branches = [
  {
    id: 'recorded', kind: 'success', arguments: ['literal-A', 250], result: { status: 'RECORDED' },
    replayResult: { status: 'RECORDED' }, participants: command.participants.map((p) => p.owner),
    state: {
      'public.order_attempts': [attemptRow('literal-A', 'PLACED', '1')],
      'public.orders': [{ order_number: '1', status: 'PLACED', amount: 250 }],
      'public.customer_orders': [{ order_number: '1' }], 'public.deliveries': [{ order_number: '1' }]
    }
  },
  {
    id: 'invalid', kind: 'refusal', arguments: ['literal-B', 0], result: { status: 'INVALID' },
    replayResult: { status: 'ALREADY_CLOSED' }, participants: ['Orders'],
    state: { ...empty, 'public.order_attempts': [attemptRow('literal-B', 'CLOSED', null)] }
  }
];
mixedTrial.additionalCommands = [{ command, recipe }];
