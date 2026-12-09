import { mkdtempSync, mkdirSync, readFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { commit, git, json, put } from '../../scripts/history.mjs';
import { digest } from '../../dist/core/public.js';
import { Snapshot } from '../../dist/driver/git.js';
import { installedRunner } from '../../dist/driver/installation.js';
import { changedPointers, hashBytes } from '../../dist/driver/transition.js';

const change = 'issue-catalog-notes';
const transition = 'architecture/transitions/' + change;
const decisions = 'architecture/decisions/' + change;
const active = 'openspec/changes/' + change;
const sqlFile = 'db/migrations/002-notes.sql';
const hash = (value) => hashBytes(Buffer.from(value));
const unitCatalog = {
  version: 1,
  schemaSha256: digest('new schema'),
  businessSchemaSha256: digest('new business schema')
};
const policyFile = '.architecture/project.json';
const ownFile = '.architecture/ownership.json';
const text = (value) => JSON.stringify(value, null, 2) + '\n';

export function transitionFixture(t) {
  const previous = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'harness-transition-'));
  git(dir, 'init', '--object-format=sha1', '-qb', 'consumer');
  process.chdir(dir);
  t.after(() => {
    process.chdir(previous);
    rmSync(dir, { recursive: true, force: true });
  });
  const putJson = (p, v) => json(dir, p, v);
  const write = (p, v) => put(dir, p, v);
  const save = (m) => new Snapshot(commit(dir, m));
  const reset = (snap) => git(dir, 'switch', '--detach', '--quiet', snap.commit);
  const api = 'apps/api/src',
    web = 'apps/web/src';
  const policy = {
    schemaVersion: 1,
    profile: 'greenfield-typescript@0.1.0',
    runnerLock: '.architecture/runner-shrinkwrap.json',
    roots: [api, web],
    contexts: {
      Catalog: { root: api + '/catalog', role: 'business', publicEntry: api + '/catalog/public.ts' },
      Web: { root: web, role: 'entry', publicEntry: web + '/main.ts' }
    },
    layers: {},
    permittedContextEdges: [],
    required: {
      'DEP-01': ['module-graph'],
      'BUD-01': ['module-budgets'],
      'UOW-01': ['transaction-participation'],
      'OWN-01': ['postgres-write-ownership'],
      'APR-01': ['lifecycle'],
      'EVD-01': ['public-contracts']
    },
    budgets: [
      { scope: api + '/catalog', metric: 'distinct-imported-contexts', severity: 'warning', threshold: 2 }
    ],
    greenfield: {
      workspaces: [
        { root: api, role: 'backend', manifest: 'apps/api/package.json', config: 'apps/api/tsconfig.json' },
        { root: web, role: 'react', manifest: 'apps/web/package.json', config: 'apps/web/tsconfig.json' }
      ],
      toolchain: { lockSha256: digest('lock'), contentSha256: digest('tools') },
      ownership: ownFile,
      transactions: '.architecture/uow.json',
      transactionProbes: '.architecture/transaction-probes.json',
      contracts: '.architecture/contracts.json',
      protectedInputs: ['.architecture/migrations.json', '.architecture/nx-tasks.json'],
      assets: []
    }
  };
  const oldSql = 'CREATE TABLE entries (id integer primary key);\n',
    migration = 'db/migrations/001-entries.sql';
  const ownership = {
    contexts: { Catalog: api + '/catalog' },
    owners: { 'public.entries': ['Catalog'] },
    requiredPaths: [api + '/catalog/public.ts'],
    schema: { tables: [{ name: 'public.entries', kind: 'r', rls: false }] },
    histories: [{ table: 'public.versions', columns: ['name'], rows: [{ name: '001-entries' }] }],
    migrations: { [migration]: hash(oldSql) },
    databaseSchema: {
      version: 1,
      schemaSha256: digest('base schema'),
      businessSchemaSha256: digest('base business schema')
    }
  };
  putJson(policyFile, policy);
  putJson(ownFile, ownership);
  write(migration, oldSql);
  putJson('.architecture/migrations.json', {
    stores: [{ id: 'primary', engine: 'postgresql' }],
    bindings: { primary: { tool: 'node-pg-migrate', version: '9.0.0', source: migration } }
  });
  putJson('.architecture/nx-tasks.json', {
    project: 'clinic',
    targets: ['behavior'],
    requiredFiles: { behavior: ['test/*.ts'] },
    protectedInputs: [],
    affectedPaths: []
  });
  putJson('.architecture/runner.json', {
    producer: { repository: 'fixture', revision: 'a'.repeat(40) },
    packageSha256: digest('driver'),
    toolPackageSha256: digest('analyzer'),
    installedSha256: installedRunner()
  });
  write(policy.runnerLock, readFileSync(new URL('../../npm-shrinkwrap.json', import.meta.url)));
  for (const p of [
    'package.json',
    'package-lock.json',
    'apps/api/package.json',
    'apps/api/tsconfig.json',
    'apps/web/package.json',
    'apps/web/tsconfig.json',
    '.architecture/contracts.json'
  ])
    putJson(p, {});
  putJson('.architecture/uow.json', { commands: [] });
  putJson('.architecture/transaction-probes.json', { schemaFiles: [migration], grants: '', commands: {} });
  write(api + '/catalog/public.ts', 'export const entry = 1;\n');
  write(web + '/main.ts', 'export const main = true;\n');
  const origin = save('Propose original project bindings');
  const adoption = {
    id: 'fixture',
    reviewer: 'reviewer',
    maintainer: 'owner',
    origin: origin.commit,
    hard: [],
    exceptions: [],
    deltas: []
  };
  putJson('.architecture/adoption.json', adoption);
  const originalBaseline = save('Adopt original project');
  const spec = 'specs/catalog-notes/spec.md',
    heading = 'Requirement: Issue a note';
  const specText = '## ADDED Requirements\n\n### ' + heading + '\nA reader SHALL receive a note.\n';
  const inventory = {
    change,
    acceptedApplication: originalBaseline.commit,
    obligations: [{ id: 'issue', version: 1, selectors: [spec + '#' + heading] }]
  };
  write(active + '/' + spec, specText);
  putJson(active + '/obligations.json', inventory);
  const design = save('Define first feature before code');
  const designReview = decisions + '/design-review.json';
  putJson(designReview, { role: 'independent reviewer', verdict: 'approved', designCommit: design.commit });
  const review = save('Review feature design');
  const obligations = [{ id: 'issue', version: 1 }];
  putJson(decisions + '/approval.json', {
    authority: 'maintainer',
    decision: 'approved',
    change,
    designCommit: design.commit,
    independentReview: { commit: review.commit, path: designReview },
    obligations,
    inventory: { commit: design.commit, path: active + '/obligations.json', sha256: hash(text(inventory)) }
  });
  write('.architecture/active-change', change + '\n');
  const approval = save('Approve feature');
  const sql = 'CREATE TABLE notes (id integer primary key);\n',
    notes = api + '/notes';
  const nextPolicy = structuredClone(policy),
    nextOwn = structuredClone(ownership);
  nextPolicy.contexts.Notes = { root: notes, role: 'business', publicEntry: notes + '/public.ts' };
  nextOwn.owners['public.notes'] = ['Notes'];
  nextOwn.contexts.Notes = notes;
  nextOwn.schema.tables.push({ name: 'public.notes', kind: 'r', rls: false });
  nextOwn.migrations[sqlFile] = hash(sql);
  nextOwn.histories[0].rows.push({ name: '002-notes' });
  nextOwn.databaseSchema = unitCatalog;
  function binding(path, old, updated) {
    return {
      path,
      kind: 'binding',
      mode: '100644',
      beforeSha256: hash(text(old)),
      sha256: hash(text(updated)),
      content: text(updated),
      pointers: changedPointers(old, updated)
    };
  }
  function stage(mutate = () => {}, deltas = []) {
    reset(approval);
    if (deltas.length) {
      putJson('.architecture/adoption.json', { ...adoption, deltas });
      save('Authorize legacy deltas');
    }
    const files = [
      binding(policyFile, policy, nextPolicy),
      binding(ownFile, ownership, nextOwn),
      {
        path: sqlFile,
        kind: 'migration',
        mode: '100644',
        beforeSha256: null,
        sha256: hash(sql),
        content: sql
      }
    ];
    const manifest = {
      version: 1,
      change,
      origin: origin.commit,
      approvalCommit: approval.commit,
      store: 'primary',
      directory: 'db/migrations',
      history: nextOwn.histories,
      catalog: unitCatalog,
      ordered: [migration, sqlFile],
      qualification: { seeds: [{ table: 'public.entries', rows: [{ id: 1 }] }] },
      expectedPrivileges: [],
      files
    };
    mutate(manifest, binding);
    putJson(transition + '/manifest.json', manifest);
    const packageCommit = save('Stage inert future inputs'),
      manifestSha256 = hash(text(manifest));
    const review = {
      decision: 'approved',
      reviewer: 'fixture-reviewer',
      packageCommit: packageCommit.commit,
      manifestSha256
    };
    putJson(transition + '/review.json', review);
    const reviewed = save('Approve exact package independently');
    const decision = {
      version: 1,
      change,
      origin: origin.commit,
      approvalCommit: approval.commit,
      packageCommit: packageCommit.commit,
      reviewCommit: reviewed.commit,
      reviewSha256: hash(text(review)),
      manifestSha256,
      obligations,
      maintainer: 'fixture-owner'
    };
    putJson('.architecture/transition.json', decision);
    const base = save('Record target-side authorization');
    return {
      manifest,
      decision,
      base,
      implementation: () => {
        reset(base);
        for (const entry of manifest.files) write(entry.path, entry.content);
        write(notes + '/public.ts', 'export const issue = () => true;\n');
        return save('Implement the approved note feature');
      }
    };
  }
  const fixture = {
    dir,
    change,
    origin,
    originalBaseline,
    approval,
    stage,
    save,
    reset,
    write,
    putJson,
    adoption,
    active,
    spec,
    specText,
    decisions,
    policyFile,
    ownFile,
    sqlFile,
    archive() {
      const dest = 'openspec/changes/archive/2026-01-15-' + change;
      mkdirSync(dirname(dest), { recursive: true });
      renameSync(active, dest);
      write('openspec/' + spec, specText.replace('## ADDED Requirements', '## Requirements'));
      return save('Archive accepted feature');
    }
  };
  return fixture;
}
