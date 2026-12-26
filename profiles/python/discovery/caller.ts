import { issueLoansPost } from './sdk/sdk.gen';

export async function borrow(baseUrl: string) {
  const result = await issueLoansPost({
    baseUrl,
    body: { copy_id: 'book' },
    headers: { 'idempotency-key': 'discovery', authorization: 'Bearer sample-a' },
    throwOnError: true
  });
  const id: number = result.data.loan_id;
  const reader: string = result.data.reader;
  return { status: result.response.status, id, reader };
}
