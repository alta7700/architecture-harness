import { createRoute, z } from '@hono/zod-openapi';
import { createRouter, id, json, message, readFailure } from '../../../../infrastructure/http/contract.ts';
import type { StorageOperations } from '../../application/operations.ts';

const copy = z.object({ copyId: id, bookId: id });
const shelf = z.object({
  shelfId: id,
  name: z.string(),
  capacity: z.number().int().positive(),
  copies: z.array(copy)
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

const move = createRoute({
  method: 'post',
  path: '/v1/copies/{copyId}/move',
  operationId: 'moveCopy',
  request: {
    params: z.object({ copyId: id }).strict(),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ expectedSourceShelfId: id, destinationShelfId: id }).strict()
        }
      }
    }
  },
  responses: {
    200: json(z.object({ copyId: id, shelfId: id }).strict(), 'Physical copy moved'),
    400: json(z.object({ code: z.literal('INVALID_REQUEST') }).strict(), 'Invalid move request'),
    404: json(
      z.object({ code: z.enum(['COPY_UNKNOWN', 'SHELF_UNKNOWN']) }).strict(),
      'Unknown copy or destination'
    ),
    409: json(
      z.object({ code: z.enum(['SHELF_FULL', 'COPY_MOVED']) }).strict(),
      'Destination full or source changed'
    ),
    500: json(z.object({ code: z.literal('SERVICE_UNAVAILABLE') }).strict(), 'Move could not be confirmed')
  }
});

export function createStorageRoutes(storage: StorageOperations) {
  const api = createRouter();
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
  api.openapi(move, async (c) => {
    const { expectedSourceShelfId, destinationShelfId } = c.req.valid('json');
    const result = await storage.moveCopy(
      c.req.valid('param').copyId,
      expectedSourceShelfId,
      destinationShelfId
    );
    if (result.accepted) return c.json(result.copy, 200);
    if (result.code === 'INVALID_REQUEST') return c.json({ code: result.code }, 400);
    if (result.code === 'COPY_MOVED' || result.code === 'SHELF_FULL')
      return c.json({ code: result.code }, 409);
    return c.json({ code: result.code }, 404);
  });
  return api;
}
