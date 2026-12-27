import { activeLoansGet } from './sdk/sdk.gen';

export async function list(baseUrl: string) {
  const result = await activeLoansGet({
    baseUrl, headers: { authorization: 'Bearer sample-a' }, throwOnError: true
  });
  const total: number = result.data.total;
  const title: string | null = result.data.items[0].title;
  return { status: result.response.status, total, title };
}
