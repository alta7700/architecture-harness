// Exercise the two actual project CI entry points against the same ordinary candidate.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { root, git, commit, json, put } from '../../../scripts/history.mjs';
import { schemaReceipt } from '../start/schema.mjs';
const [trial, checker, out] = process.argv.slice(2).map((p) => resolve(p));
const admin = new URL(process.env.HARNESS_POSTGRES_URL);
assert.match(admin.pathname, /^\/[a-zA-Z0-9_]+_test$/);
const sql = (url, q) =>
  execFileSync('psql', [url, '-XAtqw', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const {
  authorization: { approvalCommit: base }
} = JSON.parse(readFileSync(join(trial, 'history.json')));
const project = join(out, 'consumer');
mkdirSync(out, { recursive: true });
git(out, 'clone', '-q', '--no-checkout', join(trial, 'consumer'), project);
git(project, 'checkout', '--detach', '-q', base);
const marker = 'CREATE TABLE public.verification_note (id integer PRIMARY KEY);';
put(project, 'db/migrations/002-unlisted.sql', marker + '\n');
const head = commit(project, 'Exercise an ordinary unlisted migration');
git(project, 'checkout', '--detach', '-q', base);
// Build the independently prepared second database with the real migrator and its actual journal.
const installed = createRequire(
  join(checker, 'node_modules/architecture-harness-greenfield-tools/package.json')
);
const { runner } = await import(pathToFileURL(installed.resolve('node-pg-migrate')));
const fixture = join(out, 'submitted-fixture');
cpSync(join(project, 'db'), join(fixture, 'db'), { recursive: true });
put(fixture, 'db/migrations/002-unlisted.sql', marker + '\n');
const rows = [];
for (const state of ['original', 'already-migrated']) {
  const name = 'harness_guard_' + randomBytes(8).toString('hex') + '_test';
  const address = new URL(admin);
  address.pathname = '/' + name;
  sql(admin.href, 'CREATE DATABASE ' + name + ' TEMPLATE template0');
  try {
    process.env.HARNESS_POSTGRES_URL = address.href;
    schemaReceipt('prepare', project, base, base, checker);
    if (state === 'already-migrated') {
      await runner({
        databaseUrl: address.href,
        dir: join(fixture, 'db/migrations'),
        schema: 'public',
        direction: 'up',
        migrationsTable: 'library_versions',
        singleTransaction: true,
        checkOrder: true,
        log: () => {}
      });
    }
    const observe = () =>
      sql(
        address.href,
        "SELECT json_build_array(to_regclass('public.verification_note') IS NOT NULL,(SELECT json_agg(name ORDER BY run_on,id) FROM public.library_versions))"
      );
    for (const job of ['architecture', 'application']) {
      const before = observe();
      assert.deepEqual(
        JSON.parse(before),
        state === 'original' ? [false, ['001-baseline']] : [true, ['001-baseline', '002-unlisted']]
      );
      const dest = join(out, state + '-' + job);
      mkdirSync(dest);
      const architecture = job === 'architecture',
        report = join(dest, architecture ? 'report.json' : 'application.json');
      const args = architecture
        ? [join(root, 'profiles/greenfield/start/ci.sh'), project, join(dest, 'checker'), report]
        : [join(root, 'profiles/greenfield/astro/application-ci.sh'), project, dest];
      const result = spawnSync('bash', args, {
        encoding: 'utf8',
        env: { ...process.env, BASE: base, HEAD: head, DATABASE_URL: address.href }
      });
      const raw = JSON.parse(readFileSync(report));
      assert.equal(result.status, 2, result.stderr);
      assert.equal(raw.verdict.exit, 2);
      assert.match(result.stderr, /Unlisted migration directory entry: db\/migrations\/002-unlisted.sql/);
      if (!architecture) assert.deepEqual(raw.tasks, []);
      const after = observe();
      assert.equal(before, after);
      rows.push({
        base,
        head,
        state,
        job,
        before: JSON.parse(before),
        after: JSON.parse(after),
        exit: result.status,
        stage: raw.stage
      });
      json(out, 'unlisted.json', rows);
    }
  } finally {
    sql(admin.href, 'DROP DATABASE ' + name + ' WITH (FORCE)');
  }
}
console.log(JSON.stringify(rows));
