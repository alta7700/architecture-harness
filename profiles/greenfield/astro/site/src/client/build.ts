import { createClient } from '../generated/client';
import { getProduct, listProducts } from '../generated/sdk.gen';
import { createHash } from 'node:crypto';

const edition = process.env.CATALOG_EDITION;
if (!edition || !/^[a-f0-9]{64}$/.test(edition))
  throw Error('Set CATALOG_EDITION to the release edition digest');
const origin = new URL(process.env.CATALOG_BUILD_API ?? '');
const client = createClient({
  baseUrl: origin.origin,
  headers: process.env.CATALOG_BUILD_TOKEN
    ? { authorization: 'Bearer ' + process.env.CATALOG_BUILD_TOKEN }
    : {}
});

export async function readCatalog() {
  const { data } = await listProducts({ client, path: { edition: edition! }, throwOnError: true });
  const digest = createHash('sha256')
    .update(
      JSON.stringify(
        data.products.map(({ slug, title, author, category }) => ({ slug, title, author, category }))
      )
    )
    .digest('hex');
  if (data.edition !== edition || digest !== edition) throw Error('Catalog edition digest mismatch');
  return data;
}

export async function readProduct(
  slug: string,
  expected: Awaited<ReturnType<typeof readCatalog>>['products'][number]
) {
  const { data } = await getProduct({ client, path: { edition: edition!, slug }, throwOnError: true });
  if (
    data.edition !== edition ||
    data.product.slug !== slug ||
    data.product.title !== expected.title ||
    data.product.author !== expected.author ||
    data.product.category !== expected.category
  )
    throw Error('Inconsistent edition detail: ' + slug);
  return data.product;
}
