import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { CatalogOperations } from './catalog/public.ts';
import type { StorageOperations } from './storage/public.ts';

// PostgreSQL text identifiers cannot contain a zero byte.
const id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[^\u0000]+$/);
const copy = z.object({ copyId: id, bookId: id });
const shelf = z.object({
  shelfId: id,
  name: z.string(),
  capacity: z.number().int().positive(),
  copies: z.array(copy)
});
const message = <T extends z.ZodType>(code: T) => z.object({ code });
const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { 'application/json': { schema } },
  description
});
const readFailure = json(message(z.literal('SERVICE_UNAVAILABLE')), 'Cannot read this resource');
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
const listShelves = createRoute({
  method: 'get',
  path: '/v1/shelves',
  operationId: 'listShelves',
  responses: {
    200: json(z.array(shelf.omit({ copies: true })), 'Shelf directory ordered by shelf ID'),
    500: readFailure
  }
});
const getShelf = createRoute({
  method: 'get',
  path: '/v1/shelves/{shelfId}',
  operationId: 'readShelf',
  request: { params: z.object({ shelfId: id }) },
  responses: {
    200: json(shelf, 'Shelf and its physical copies'),
    400: json(message(z.literal('INVALID_REQUEST')), 'Invalid shelf identifier'),
    404: json(message(z.literal('SHELF_UNKNOWN')), 'Shelf does not exist'),
    500: readFailure
  }
});
const intake = createRoute({
  method: 'post',
  path: '/v1/copies',
  operationId: 'acceptCopy',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: z.object({ bookId: id, shelfId: id }).strict() } }
    }
  },
  responses: {
    201: json(copy.extend({ shelfId: id }), 'Physical copy accepted onto the shelf'),
    400: json(message(z.literal('INVALID_REQUEST')), 'Invalid intake request'),
    404: json(message(z.enum(['BOOK_UNKNOWN', 'SHELF_UNKNOWN'])), 'Unknown book or shelf'),
    409: json(message(z.literal('SHELF_FULL')), 'Shelf has no remaining space'),
    500: json(
      message(z.literal('SERVICE_UNAVAILABLE')),
      'Intake could not be confirmed. Read the destination shelf before a new intake.'
    )
  }
});
export interface HttpOperations {
  catalog: Pick<CatalogOperations, 'listBooks'>;
  storage: StorageOperations;
}

export function createLibrary({ catalog, storage }: HttpOperations) {
  const api = new OpenAPIHono({
    defaultHook: (validation, c) => {
      if (!validation.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
    }
  });
  api.openapi(listBooks, async (c) => c.json(await catalog.listBooks(), 200));
  api.openapi(listShelves, async (c) => c.json(await storage.listShelves(), 200));
  api.openapi(getShelf, async (c) => {
    const result = await storage.readShelf(c.req.valid('param').shelfId);
    if (!result) return c.json({ code: 'SHELF_UNKNOWN' } as const, 404);
    return c.json(result, 200);
  });
  api.openapi(intake, async (c) => {
    const { bookId, shelfId } = c.req.valid('json');
    const result = await storage.acceptCopy(bookId, shelfId);
    if (result.accepted) return c.json(result.copy, 201);
    if (result.code === 'SHELF_FULL') return c.json({ code: result.code }, 409);
    return c.json({ code: result.code }, 404);
  });
  return api;
}
