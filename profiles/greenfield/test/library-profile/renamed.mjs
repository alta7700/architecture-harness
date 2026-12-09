import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPostgres } from '../../toolchain/postgres-catalog.mjs';
import { readSchemaEvidence } from '../../toolchain/postgres-schema.mjs';
import { commit, git, json, read, root } from '../../../../scripts/history.mjs';

// Change only the disposable library's owner-module path and physical SQL namespace.
export function checkRenamedProject(app, base, run) {
  git(app, 'switch', '--quiet', '--detach', base);
  const admin = new URL(process.env.HARNESS_POSTGRES_URL);
  if (!admin.pathname.endsWith('_test')) throw Error('Expected a disposable PostgreSQL admin target');
  const db = 'renamed_' + randomUUID().replaceAll('-', '') + '_test';
  const address = new URL(admin);
  address.pathname = '/' + db;
  const sql = (q) => execFileSync('psql', [admin.href, '-Xqw', '-v', 'ON_ERROR_STOP=1', '-c', q]);
  sql('CREATE DATABASE ' + db + ' TEMPLATE template0');
  try {
    const hash = (p) =>
      createHash('sha256')
        .update(readFileSync(join(app, p)))
        .digest('hex');
    const before = hash('db/001-baseline.sql');
    for (const file of git(app, 'ls-files')
      .split('\n')
      .filter((p) => /\.(?:[cm]?ts[x]?|mjs|json|sql)$/.test(p))) {
      const current = read(app, file);
      const next = current
        .replaceAll('modules/storage', 'modules/stacks')
        .replaceAll('storage.shelves', 'stacks.shelves')
        .replaceAll('storage.copies', 'stacks.copies')
        .replaceAll('SCHEMA storage', 'SCHEMA stacks');
      if (current !== next) writeFileSync(join(app, file), next);
    }
    const module = 'apps/api/src/modules/';
    renameSync(join(app, module + 'storage'), join(app, module + 'stacks'));
    const setup = 'scripts/setup.ts',
      after = hash('db/001-baseline.sql');
    writeFileSync(join(app, setup), read(app, setup).replace(before, after));
    const file = '.architecture/ownership.json',
      binding = JSON.parse(read(app, file));
    for (const p of Object.keys(binding.migrations)) binding.migrations[p] = hash(p);
    binding.histories.find((h) => h.table === 'public.library_migrations').rows[0].digest = after;
    symlinkSync(join(root, 'examples/library/node_modules'), join(app, 'node_modules'), 'dir');
    execFileSync('npm', ['run', 'db:migrate'], {
      cwd: app,
      env: { ...process.env, DATABASE_URL: address.href },
      stdio: 'pipe'
    });
    unlinkSync(join(app, 'node_modules'));
    const { full, business } = readSchemaEvidence(q => readPostgres(address.href, q), binding.histories);
    binding.databaseSchema = { version: 1, schemaSha256: full.sha256, businessSchemaSha256: business.sha256 };
    json(app, file, binding);
    const origin = commit(app, 'Rebind the synthetic module and physical datasets');
    const adoption = JSON.parse(read(app, '.architecture/adoption.json'));
    json(app, '.architecture/adoption.json', { ...adoption, id: 'renamed-fixture', origin });
    const adopted = commit(app, 'Adopt the renamed disposable fixture');
    const report = run('renamed-binding', ['check', '--base', adopted, '--head', adopted], 0, {
      HARNESS_POSTGRES_URL: address.href
    });
    if (
      !report.evidence.ownership.witnesses.some(
        (w) => w.table === 'stacks.copies' && w.location.includes('/modules/stacks/')
      )
    )
      throw Error('Missing evidence for the renamed owner path and dataset');
  } finally {
    sql('DROP DATABASE ' + db);
  }
}
