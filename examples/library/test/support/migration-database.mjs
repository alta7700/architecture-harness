import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

export async function isolatedDatabase(t) {
  const target = new URL(process.env.DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.MIGRATION_TEST_ADMIN_URL ?? target.href });
  const name = 'library_' + randomUUID().replaceAll('-', '') + '_test';
  try {
    assert.match(target.pathname, /_test$/);
    const rolePool = new Pool({ connectionString: target.href });
    let quotedRole;
    try {
      const result = await rolePool.query('SELECT quote_ident(current_user) AS owner');
      quotedRole = result.rows[0].owner;
    } finally {
      await rolePool.end();
    }
    await admin.query(`CREATE DATABASE ${name} OWNER ${quotedRole}`);
  } catch (error) {
    await admin.end();
    throw error;
  }
  target.pathname = '/' + name;
  const pool = new Pool({ connectionString: target.href });
  t.after(async () => {
    try {
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    } finally {
      await admin.end();
    }
  });
  return { url: target.href, pool };
}
