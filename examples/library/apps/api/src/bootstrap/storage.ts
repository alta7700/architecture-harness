import type { Pool } from 'pg';
import { createCatalog } from '../catalog/public.ts';
import { createPostgresUnitOfWork, createReadShelf, createStorage } from '../storage/public.ts';

export function assembleStorage(pool: Pool) {
  const catalog = createCatalog(pool);
  return createStorage({
    containsBook: catalog.containsBook,
    unitOfWork: createPostgresUnitOfWork(pool),
    readShelf: createReadShelf(pool)
  });
}
