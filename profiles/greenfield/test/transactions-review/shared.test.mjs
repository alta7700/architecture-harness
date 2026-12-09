import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { enrollment, enrollmentPrivileges } from '../../transitions/fixture/enrollment.mjs';
import { acceptedLibrary } from '../library-profile/accepted-library.mjs';

const tools =
  process.env.HARNESS_GREENFIELD_TOOLS ?? fileURLToPath(new URL('../../toolchain/', import.meta.url));
const { readSchema } = await import(pathToFileURL(resolve(tools, 'postgres-schema.mjs')));
const { inspectFixture } = await import(pathToFileURL(resolve(tools, 'transaction-fixtures.mjs')));
const { inspectWriteSites } = await import(pathToFileURL(resolve(tools, 'write-sites.mjs')));
const library = acceptedLibrary();
const text = (path) => readFileSync(new URL(path, library), 'utf8');
const infra = 'apps/api/src/infrastructure/postgres/';
const manifests = Object.fromEntries(
  ['package.json', 'package-lock.json', 'apps/api/package.json', 'apps/web/package.json'].map((p) => [
    p,
    text(p)
  ])
);
const docker = (args, input) => execFileSync('docker', args, { input, encoding: 'utf8' }).trim();
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
async function withPostgres(work) {
  const db = docker([
    'run',
    '--rm',
    '-d',
    '--network=none',
    '-e',
    'POSTGRES_PASSWORD=' + randomBytes(20).toString('hex'),
    image
  ]);
  try {
    const connection = (database) => (input) =>
      docker(
        ['exec', '-i', db, 'psql', '-XAtqw', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database],
        input
      );
    const sql = connection('postgres');
    for (let i = 0; ; i++) {
      if (docker(['exec', db, 'cat', '/proc/1/comm']) === 'postgres') {
        try {
          if (sql('SELECT 1') === '1') break;
        } catch {}
      }
      if (i > 100) throw Error('Fresh independent PostgreSQL failed to start');
      await setTimeout(100);
    }
    return await work(sql, connection);
  } finally {
    docker(['stop', '-t', '1', db]);
  }
}
const digest = await withPostgres((sql) => {
  sql(enrollment.sql);
  return readSchema(sql).sha256;
});
function copy(input) {
  return structuredClone(input);
}
async function verify(mutate = () => {}) {
  const files = { ...enrollment.sources };
  for (const file of ['unit-of-work.ts', 'transactions.ts']) files[infra + file] = text(infra + file);
  const c = {
    files,
    command: copy(enrollment.command),
    recipe: copy(enrollment.recipe),
    grants: enrollment.grants,
    expectedPrivileges: enrollmentPrivileges(),
    baseGrants: '',
    baseFiles: [],
    baseCommands: {},
    extraRecipes: {}
  };
  mutate(c);
  const old = JSON.parse(readFileSync(new URL('../library-profile/ownership.json', import.meta.url), 'utf8'));
  const binding = {
    contexts: { Registry: 'apps/api/src/modules/registry', Access: 'apps/api/src/modules/access' },
    requiredPaths: Object.keys(files),
    externals: ['pg'],
    transports: old.transports
  };
  const ownership = await inspectWriteSites(files, binding);
  ownership.witnesses = ownership.writes.map((w) => ({ ...w, owner: enrollment.owners[w.table]?.[0] }));
  const probes = {
    schemaFiles: ['fixture.sql'],
    grants: c.grants,
    commands: { 'Registry.enroll': c.recipe, ...c.extraRecipes }
  };
  const input = {
    files: { ...files, ...manifests, 'fixture.sql': enrollment.sql, ...Object.fromEntries(c.baseFiles) },
    sources: files,
    manifests,
    publicEntries: enrollment.publicEntries,
    schemaTransition: {
      baseGrants: c.baseGrants,
      baseCommands: c.baseCommands,
      baseSchemaFiles: c.baseFiles.map(([p]) => p),
      historyTables: [],
      expectedCatalog: digest,
      expectedPrivileges: c.expectedPrivileges
    },
    probes,
    inventory: { commands: [c.command] },
    ownership
  };
  const proc = spawnSync(process.execPath, [join(tools, 'worker.mjs'), 'transactions'], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 250000,
    maxBuffer: 16000000
  });
  if (proc.error) throw proc.error;
  const report = JSON.parse(proc.stdout);
  assert.equal(proc.status, report.exit, proc.stderr);
  return report;
}
test('real shared enrollment, refused enrollment, both fault points, retry, contention and scope expiry', async () => {
  const report = await verify();
  assert.equal(
    report.exit,
    0,
    JSON.stringify({
      gaps: report.gaps,
      blocking: report.blocking,
      observed: report.observed.map((o) => [o.mode, o.trace.failure])
    })
  );
  assert.equal(report.schemaTransition.businessSchemaSha256, digest);
  assert.equal(report.observed.length, 16);
  const expiry = report.observed.find((o) => o.mode === 'late').trace.expiry;
  for (const when of ['during', 'after'])
    assert.deepEqual(Object.keys(expiry[when]).sort(), Object.keys(enrollment.recipe.shared.late).sort());
  const [shared] = report.sharedCommands;
  assert.deepEqual(
    shared.recoveries.map((r) => [r.attempt, r.parameterMatches, r.rowMatches, r.rows, r.beforeWrites]),
    [
      ['attempt-1', true, true, 1, true],
      ['attempt-2', true, true, 1, true]
    ]
  );
  assert.deepEqual(
    shared.participants.map((p) => p.owner),
    enrollment.command.participants.map((p) => p.owner)
  );
  assert.deepEqual(shared.preconditions, [
    { table: 'public.enrollment_slots', commandFirst: true, contenderFirst: true }
  ]);
  for (const entry of report.observed.filter((v) => v.mode.startsWith('conflict-')))
    assert.equal(entry.table, 'public.enrollment_slots');
  assert.deepEqual(
    report.observed.filter((v) => v.mode === 'fault').map((v) => v.faultOwner),
    enrollment.recipe.shared.branches.filter((b) => b.kind === 'success').flatMap((b) => b.participants)
  );
  assert.ok(report.observed.filter((o) => o.mode.startsWith('conflict-')).every((o) => o.trace.waited));
});
test('retaining a declared table without a concurrency observation is incomplete', async () => {
  const r = await verify((c) => {
    c.command.preconditions.push('public.passes');
  });
  assert.equal(r.exit, 2);
  assert.ok(r.gaps.some((g) => g.reason.includes('two-session')));
});
test('widening an old grant on a future table is observed even if the statement is unchanged', async () => {
  const r = await verify((c) => {
    c.baseGrants = 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO probe';
    c.grants = c.baseGrants + ';' + enrollment.grants;
    c.expectedPrivileges = c.expectedPrivileges.filter(
      (p) => p.object !== 'table:public.enrollments' || p.privilege !== 'SELECT' || p.role !== 'probe'
    );
  });
  assert.equal(r.exit, 2);
  assert.ok(r.gaps.some((g) => g.reason.includes('Effective probe privileges')));
});
test('an explicit manifest cannot justify reading a write-only participant table', async () => {
  const r = await verify((c) => {
    c.grants += '; GRANT SELECT ON public.passes TO probe';
    for (const object of ['table:public.passes', 'column:public.passes.id']) {
      c.expectedPrivileges.push({ role: 'probe', object, privilege: 'SELECT' });
    }
  });
  assert.equal(r.exit, 2);
  assert.ok(
    r.gaps.some((g) => g.reason.includes('New probe privilege')),
    JSON.stringify(r.gaps)
  );
});
test('an unused browse operation cannot justify additional read access for the real command', async () => {
  const r = await verify((c) => {
    c.grants += '; GRANT SELECT ON public.passes TO probe';
    for (const object of ['table:public.passes', 'column:public.passes.id'])
      c.expectedPrivileges.push({ role: 'probe', object, privilege: 'SELECT' });
    const file = 'apps/api/src/modules/access/repository.ts';
    c.files[file] = c.files[file].replace(
      '    async save',
      "    async browse() { return await sql.query('SELECT id FROM public.passes'); },\n    async save"
    );
  });
  assert.equal(r.exit, 2);
  assert.ok(r.observed.length >= 10);
  assert.ok(
    r.gaps.some((g) => g.reason.includes('New probe privilege') && g.reason.includes('public.passes')),
    JSON.stringify(r.gaps)
  );
});
test('a recipe without a bound command cannot extend the read-only observer scope', async () => {
  const r = await verify((c) => {
    c.extraRecipes['Access.browse'] = { ...c.recipe, observe: 'SELECT id FROM public.passes' };
  });
  assert.equal(r.exit, 2);
  assert.ok(
    r.gaps.some((g) => g.reason.includes('Unbound transaction recipe: Access.browse')),
    JSON.stringify(r.gaps)
  );
});
test('a single successful use case at a different PostgreSQL isolation is a confirmed violation', async () => {
  const r = await verify((c) => {
    c.command.isolation = 'repeatable read';
    c.recipe.shared.branches = c.recipe.shared.branches.filter((b) => b.id !== 'another-attempt');
  });
  assert.equal(r.exit, 1, JSON.stringify(r.gaps));
  assert.ok(r.blocking.some((b) => b.reason.includes('isolation')));
});
test('a recovery query with the accepted SQL but a different attempt argument is a confirmed violation', async () => {
  const r = await verify((c) => {
    const file = 'apps/api/src/modules/registry/repository.ts';
    c.files[file] = c.files[file].replace(
      "SELECT id FROM public.enrollments WHERE id = $1', [id]",
      "SELECT id FROM public.enrollments WHERE id = $1', ['enroll-1']"
    );
  });
  assert.equal(r.exit, 1, JSON.stringify(r.gaps));
  assert.ok(r.blocking.some((b) => b.reason.includes('did not identify this committed attempt')));
  assert.deepEqual(
    r.sharedCommands[0].recoveries.map((v) => [v.parameterMatches, v.rowMatches, v.rows]),
    [
      [true, true, 1],
      [false, false, 0]
    ]
  );
});
test('a participant opened outside the coordinator is detected on the real command', async () => {
  const r = await verify((c) => {
    const f = 'apps/api/src/modules/registry/repository.ts';
    c.files[f] =
      "import { Pool } from 'pg';\n" +
      c.files[f].replace(
        "await sql.query('INSERT INTO public.enrollments (id) VALUES ($1)', [id]);",
        "const extra = new Pool({connectionString:process.env.DATABASE_URL});\n      try { await extra.query('INSERT INTO public.enrollments (id) VALUES ($1)', [id]); } finally { await extra.end(); }"
      );
  });
  assert.ok(r.blocking.some((b) => b.reason.includes('session') || b.reason.includes('persisted')));
  assert.ok(r.observed.some((o) => o.trace.events?.some((e) => e.bypassedRunner)));
});
test('retained public operations cannot dispatch SQL during the completion decision', async () => {
  const r = await verify((c) => {
    const file = infra + 'unit-of-work.ts';
    c.files[file] = c.files[file]
      .replace('        return { finish: decideCompletion(value), value };', '')
      .replace(
        '          value = await work(createRepository(scope.session));',
        '          value = await work(createRepository(scope.session));\n          return { finish: decideCompletion(value), value };'
      );
  });
  assert.ok(r.blocking.some((b) => b.reason.includes('retained participant')));
});
test('schema and ACL verification detect changes outside the accepted old fixture', async () => {
  const r = await verify((c) => {
    c.baseCommands = {
      'Registry.enroll': {
        ...copy(c.recipe),
        reset: c.recipe.reset + '; INSERT INTO public.enrollment_slots VALUES (2,TRUE)'
      }
    };
  });
  assert.equal(r.exit, 2);
  assert.ok(r.gaps.some((g) => g.reason.includes('Original seed')));
});

test('a reviewed incoming-FK reset preserves every old seeded column on fresh PostgreSQL databases', async () => {
  await withPostgres(async (sql, connection) => {
    sql('CREATE ROLE probe; CREATE ROLE probe_reader');
    sql('CREATE DATABASE base_seed');
    sql('CREATE DATABASE upgraded_seed');
    const baselineSql = connection('base_seed'),
      candidateSql = connection('upgraded_seed');
    const old = 'CREATE TABLE public.parent_probe(id integer primary key, label text not null)';
    candidateSql(old);
    candidateSql(
      'CREATE TABLE public.child_probe(id integer primary key, parent integer references public.parent_probe(id)); CREATE TABLE public.unrelated_probe(id integer)'
    );
    const reset = "TRUNCATE public.parent_probe; INSERT INTO public.parent_probe VALUES (7,'preserved')";
    const previous = { reset, observe: 'SELECT count(*) FROM public.parent_probe' };
    const updated = {
      ...previous,
      reset: reset.replace('TRUNCATE public.parent_probe', 'TRUNCATE public.child_probe, public.parent_probe')
    };
    const args = {
      baselineSql,
      candidateSql,
      transition: {
        baseGrants: '',
        baseCommands: { 'Fixture.observe': previous },
        baseSchemaFiles: ['old'],
        historyTables: [],
        expectedCatalog: readSchema(candidateSql).sha256,
        expectedPrivileges: []
      },
      probes: { grants: '', commands: { 'Fixture.observe': updated } },
      files: { old },
      inventory: { commands: [{ owner: 'Fixture', operation: 'observe' }] },
      ownership: { sites: [] }
    };
    const evidence = await inspectFixture(args);
    assert.match(evidence.seeds['Fixture.observe'], /^[a-f0-9]{64}$/);
    assert.equal(candidateSql('SELECT count(*) FROM public.parent_probe'), '0');
    args.probes.commands['Fixture.observe'] = {
      ...updated,
      reset: updated.reset.replace(
        'TRUNCATE public.child_probe',
        'TRUNCATE public.unrelated_probe,public.child_probe'
      )
    };
    await assert.rejects(inspectFixture(args), /unrelated or missing FK tables/);
  });
});
