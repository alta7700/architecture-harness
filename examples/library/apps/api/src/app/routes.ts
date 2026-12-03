import { OpenAPIHono } from '@hono/zod-openapi';
import { createCatalogRoutes, type CatalogOperations } from '../modules/catalog/public.ts';
import { createStorageRoutes, type StorageOperations } from '../modules/storage/public.ts';

export interface HttpOperations {
  catalog: Pick<CatalogOperations, 'listBooks'>;
  storage: StorageOperations;
}

export function createLibrary({ catalog, storage }: HttpOperations) {
  const api = new OpenAPIHono();
  api.route('/', createCatalogRoutes(catalog));
  api.route('/', createStorageRoutes(storage));
  return api;
}
