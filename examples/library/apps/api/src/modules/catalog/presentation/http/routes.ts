import { createRoute, z } from '@hono/zod-openapi';
import { createRouter, id, json, readFailure } from '../../../../infrastructure/http/contract.ts';
import type { CatalogOperations } from '../../application/operations.ts';

const listBooks = createRoute({
  method: 'get',
  path: '/v1/books',
  operationId: 'listBooks',
  responses: {
    200: json(
      z.array(z.object({ bookId: id, title: z.string(), author: z.string() })),
      'Book directory ordered by book ID'
    ),
    500: readFailure
  }
});

export function createCatalogRoutes(catalog: Pick<CatalogOperations, 'listBooks'>) {
  const api = createRouter();
  api.openapi(listBooks, async (c) => c.json(await catalog.listBooks(), 200));
  return api;
}
