import { createRoute, z } from '@hono/zod-openapi';
import { createRouter, json } from '../../../../infrastructure/http/contract.ts';
import type { editionCatalog } from '../../application/editions.ts';

const edition = z.string();
const product = z.object({ slug: z.string(), title: z.string(), author: z.string(), category: z.string() });
const list = z.object({ edition, products: z.array(product) });
const retired = json(z.object({ code: z.literal('EDITION_UNAVAILABLE') }), 'Edition unavailable');
const failed = json(z.object({ code: z.literal('SERVICE_UNAVAILABLE') }), 'Read failed');
const listRoute = createRoute({
  method: 'get',
  path: '/v1/editions/{edition}/products',
  operationId: 'listProducts',
  request: { params: z.object({ edition }) },
  responses: { 200: json(list, 'Edition catalog'), 410: retired, 503: failed }
});
const detailRoute = createRoute({
  method: 'get',
  path: '/v1/editions/{edition}/products/{slug}',
  operationId: 'getProduct',
  request: { params: z.object({ edition, slug: z.string() }) },
  responses: {
    200: json(z.object({ edition, product }), 'Product'),
    404: json(z.object({ code: z.literal('PRODUCT_NOT_FOUND') }), 'Unknown product'),
    410: retired,
    503: failed
  }
});
const categoryRoute = createRoute({
  method: 'get',
  path: '/v1/editions/{edition}/categories/{category}/products',
  operationId: 'listCategoryProducts',
  request: { params: z.object({ edition, category: z.string() }) },
  responses: { 200: json(list, 'Matching products'), 410: retired, 503: failed }
});

export function createPublications(catalog: ReturnType<typeof editionCatalog>) {
  const api = createRouter();
  api.openapi(listRoute, (c) => {
    const value = catalog.listProducts(c.req.valid('param').edition);
    return value
      ? c.json({ edition: value.edition, products: [...value.products] }, 200)
      : c.json({ code: 'EDITION_UNAVAILABLE' } as const, 410);
  });
  api.openapi(detailRoute, (c) => {
    const { edition, slug } = c.req.valid('param');
    const value = catalog.getProduct(edition, slug);
    if (!value) return c.json({ code: 'EDITION_UNAVAILABLE' } as const, 410);
    return value.product
      ? c.json({ edition, product: value.product }, 200)
      : c.json({ code: 'PRODUCT_NOT_FOUND' } as const, 404);
  });
  api.openapi(categoryRoute, (c) => {
    const { edition, category } = c.req.valid('param');
    const value = catalog.listCategoryProducts(edition, category);
    return value ? c.json(value, 200) : c.json({ code: 'EDITION_UNAVAILABLE' } as const, 410);
  });
  api.onError((_error, c) => c.json({ code: 'SERVICE_UNAVAILABLE' } as const, 503));
  return api;
}
