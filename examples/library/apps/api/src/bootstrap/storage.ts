import type { Pool } from 'pg';
import type { createCatalog } from '../catalog/public.ts';
import { createStorage } from '../storage/public.ts';

export function assembleStorage(pool: Pool, catalog: ReturnType<typeof createCatalog>) {
  return createStorage(pool, { containsBook: catalog.containsBook });
}
