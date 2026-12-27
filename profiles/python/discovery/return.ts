import { returnLoan } from './sdk/sdk.gen';

// A decimal input must come directly from a lossless source.
export async function giveBack(baseUrl: string, value: string | number) {
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value <= 0))
    return { refused: 'exact decimal required' } as const;
  const loanId = String(value);
  if (!/^[1-9][0-9]{0,18}$/.test(loanId) || BigInt(loanId) > 9223372036854775807n)
    return { refused: 'invalid decimal' } as const;
  const result = await returnLoan({
    baseUrl,
    path: { loanId },
    headers: { 'idempotency-key': 'discovery', authorization: 'Bearer sample-a' },
    throwOnError: true
  });
  const id: string = result.data.loan_id;
  const operation: "return" = result.data.operation;
  if (operation !== "return") throw Error("Unexpected receipt operation");
  return { status: result.response.status, id, receipt: result.data };
}
