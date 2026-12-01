import { Pool } from 'pg';

export function connectDatabase() {
  return new Pool({
    connectionString: process.env.DATABASE_URL ?? 'postgresql://library:library@127.0.0.1:55435/library',
    connectionTimeoutMillis: 5000
  });
}
