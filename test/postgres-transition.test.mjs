import assert from 'node:assert/strict';
import { rmSync, symlinkSync } from 'node:fs';
import { test } from 'node:test';
import { resolvePolicy } from '../dist/driver/policy.js';
import { planTransition, hashBytes, adoptedTransition } from '../dist/driver/transition.js';
import { adoptTransition } from '../dist/driver/transition-adoption.js';
import { digest, finish, requirements } from '../dist/core/public.js';
import { approvalEvidence } from '../dist/driver/obligations.js';
import { reviewEvidence } from '../dist/driver/lifecycle.js';
import { git } from '../scripts/history.mjs';
import { transitionFixture } from './support/postgres-transition.mjs';

test('authorization, candidate projection and controls', async (t) => {
  const f = transitionFixture(t);
  const a = f.stage(),
    b = a.base,
    h = a.implementation();
  const problems = [],
    findings = [];
  const base = resolvePolicy(b, b, null, findings, problems);
  assert.equal(base.transition.mode, 'baseline');
  assert.equal(base.policy.contexts.Notes, undefined);
  assert.equal(resolvePolicy(b, b, f.change, findings, problems).transition.mode, 'baseline');
  const projected = resolvePolicy(b, h, f.change, findings, problems);
  assert.deepEqual(findings, []);
  assert.deepEqual(problems, []);
  assert.equal(projected.policy.contexts.Notes.publicEntry, 'apps/api/src/notes/public.ts');
  assert.equal(projected.transition.mode, 'candidate');
  assert.equal(projected.transition.identity.manifestSha256, a.decision.manifestSha256);
  assert.deepEqual(JSON.parse(projected.overrides.get(f.ownFile)).histories, a.manifest.history);
  assert.throws(() => planTransition(b, h, 'other-feature'), /unselected/);
  assert.throws(() => planTransition(f.approval, h, f.change), /Activation record/);
  assert.throws(() => planTransition(h, h, null), /bytes differ|implementation|origin/);
  const controls = [
    ['unlisted migration', () => f.write('db/migrations/099-extra.sql', 'select 1'), /Unlisted/],
    ['altered SQL', () => f.write(f.sqlFile, 'CREATE TABLE other(id integer);'), /Submitted bytes/],
    ['selector', () => f.write('.architecture/active-change', 'different\n'), /Selector/],
    [
      'authority',
      () => f.putJson('.architecture/transition.json', { ...a.decision, maintainer: 'other' }),
      /Activation/
    ],
    ['package', () => f.putJson('architecture/transitions/' + f.change + '/manifest.json', {}), /Authority/],
    [
      'alternate transition package',
      () => f.putJson('architecture/transitions/other/review.json', {}),
      /Authority/
    ],
    ['existing design review', () => f.putJson(f.decisions + '/design-review.json', {}), /Authority/],
    [
      'unlisted delivery input',
      () => f.write('scripts/rehearsal.config.mjs', 'export default {};'),
      /Unlisted/
    ],
    [
      'symlink',
      () => {
        rmSync(f.sqlFile);
        symlinkSync('../other', f.sqlFile);
      },
      /regular data/
    ],
    ['missing module', () => rmSync('apps/api/src/notes/public.ts'), /Missing implementation/]
  ];
  for (const [label, edit, reason] of controls)
    await t.test(label, () => {
      f.reset(h);
      edit();
      const candidate = f.save(label);
      assert.throws(() => planTransition(b, candidate, f.change), reason);
    });
  await t.test('approved manifest cannot relax an established owner', () => {
    const wrong = f.stage((manifest) => {
      const item = manifest.files.find((x) => x.path === f.ownFile);
      const changed = JSON.parse(item.content);
      changed.owners['public.entries'] = ['Notes'];
      item.content = JSON.stringify(changed, null, 2) + '\n';
      item.sha256 = hashBytes(Buffer.from(item.content));
      item.pointers.push('/owners/public.entries/0');
    });
    assert.throws(() => planTransition(wrong.base, wrong.base, f.change), /Existing binding changed/);
  });
  await t.test('two authorities cannot cover the same JSON pointer', () => {
    const wrong = f.stage(() => {}, [{ file: f.policyFile, pointer: '/contexts/Notes', change: f.change }]);
    assert.throws(() => planTransition(wrong.base, wrong.base, f.change), /Overlapping approvals/);
  });
  await t.test('Apply checks future command references before new roots exist', () => {
    const wrong = f.stage((manifest, binding) => {
      manifest.files.push(
        binding(
          '.architecture/uow.json',
          { commands: [] },
          { commands: [{ owner: 'Notes', operation: 'issue', store: 'primary' }] }
        )
      );
    });
    assert.throws(() => planTransition(wrong.base, wrong.base, f.change), /Unresolved command/);
  });
});

// Adapter behavior and real PostgreSQL observations are exercised by the installed qualification.
// This test runs the real policy, approval, conformance, model and archive checks over a Git chain.
test('archived transition needs independent authority and two archive gates before the target CAS', async (t) => {
  const f = transitionFixture(t);
  const a = f.stage(),
    b = a.base,
    implementation = a.implementation();
  const plan = planTransition(b, implementation, f.change);
  const runner = b.json('.architecture/runner.json');
  function expectedSchema(base, head, effective) {
    const ownership = JSON.parse(effective.overrides.get(f.ownFile));
    const files = Object.keys(ownership.migrations)
      .sort()
      .map((path) => ({
        path,
        mode: head.entries.get(path).mode,
        sha256: hashBytes(head.read(path))
      }));
    const data = {
      version: 1,
      store: 'primary',
      directory: 'db/migrations',
      inputs: files,
      ordered: files.map((file) => ({ ...file, version: Number(file.path.split('/').pop().split('-')[0]) }))
    };
    return {
      version: 1,
      producer: runner.producer.revision,
      transition: effective.transition?.identity ?? null,
      origin: effective.adoption.origin,
      effectivePolicySha256: effective.policyHash,
      expected: ownership.databaseSchema,
      history: ownership.histories,
      migration: {
        ...data,
        added: files.filter((f) => !base.entries.has(f.path)).map((f) => f.path),
        sha256: digest(data)
      }
    };
  }
  const adopt = (options) => adoptTransition(options, async (...args) => expectedSchema(...args));
  function report(base, head, stage) {
    const changed = stage === 'baseline' ? null : f.change;
    const lifecycle = changed
      ? approvalEvidence(base, head, changed, base.json(f.policyFile).roots)
      : { blockers: [], gaps: [] };
    const effective = resolvePolicy(base, head, changed, [], []),
      ownership = JSON.parse(effective.overrides.get(f.ownFile));
    const input = {
      baseCommit: base.commit,
      headCommit: head.commit,
      baseTree: base.tree,
      headTree: head.tree,
      effectivePolicySha256: effective.policyHash,
      lockBlob: effective.lockBlob,
      profile: effective.policy.profile
    };
    const required = requirements(effective.policy, [...head.entries.keys()]);
    const evidence = {
      lifecycle: { ...lifecycle, stage },
      installation: runner,
      adoption: effective.adoption,
      schema: expectedSchema(base, head, effective),
      database: {
        ...ownership.databaseSchema,
        applied: ownership.histories.map((h) => h.rows),
        appliedOrder: Object.keys(ownership.migrations)
          .sort()
          .map((p) =>
            p
              .split('/')
              .pop()
              .replace(/\.sql$/, '')
          )
      },
      fixture: 'unit input'
    };
    const results = required.map((row) => ({
      schemaVersion: 1,
      check: row.check,
      scope: row.scope,
      adapter: 'synthetic-adapter',
      tool: 'fixture',
      command: ['fixture'],
      rawExit: 0,
      observedInputSha256: digest(input),
      reporter: 'json',
      evidenceRef: '#/evidence/fixture',
      covered: row.expected,
      findings: [],
      unresolved: []
    }));
    return finish(changed, input, required, results, evidence, [], []);
  }
  const implemented = report(b, implementation, 'check');
  f.putJson(f.decisions + '/evidence.json', implemented);
  const recorded = f.save('Record synthetic adapter observations');
  f.putJson(f.decisions + '/verdict.json', {
    role: 'independent conformance reviewer',
    verdict: 'conforms',
    approval: f.approval.commit,
    implementation: implementation.commit,
    evidence: recorded.commit,
    reportSha256: digest(implemented),
    warnings: {},
    modelValues: [{ pointer: '/catalog', value: 'notes' }]
  });
  const reviewed = f.save('Record independent feature verdict');
  f.putJson(f.decisions + '/acceptance.json', {
    role: 'maintainer',
    decision: 'accepted',
    verdict: reviewed.commit
  });
  const accepted = f.save('Record maintainer acceptance');
  f.putJson('architecture/model.json', {
    approval: f.approval.commit,
    verdict: reviewed.commit,
    acceptance: accepted.commit,
    reason: 'Add notes',
    catalog: 'notes'
  });
  const model = f.save('Synchronize model');
  f.putJson(f.active + '/model-sync.json', {
    change: f.change,
    model: { path: 'architecture/model.json', commit: model.commit }
  });
  const before = f.save('Link model before archive'),
    archived = f.archive();
  function archiveReceipt(head) {
    const r = report(b, head, 'archive');
    const review = reviewEvidence(b, head, f.change, r, b.json(f.policyFile).roots, true);
    assert.deepEqual(review.blockers, []);
    assert.deepEqual(review.gaps, []);
    r.evidence.conformance = review;
    return r;
  }
  const beforeArchive = archiveReceipt(before),
    afterArchive = archiveReceipt(archived);
  f.putJson('.architecture/adoption.json', {
    ...f.adoption,
    origin: archived.commit,
    schemaTransition: {
      change: f.change,
      manifestSha256: plan.identity.manifestSha256,
      packageCommit: plan.identity.packageCommit,
      archived: archived.commit,
      decisionCommit: plan.identity.decisionCommit
    }
  });
  rmSync('.architecture/transition.json');
  rmSync('.architecture/active-change');
  const d = f.save('Consume transition on independently authorized adoption');
  const adopted = adoptedTransition(d);
  assert.deepEqual(adopted.catalog, a.manifest.catalog);
  const next = report(d, d, 'baseline'),
    ref = 'refs/heads/verified-target';
  git(f.dir, 'update-ref', ref, b.commit);
  const auth = {
    version: 1,
    authority: 'maintainer',
    decision: 'adopt',
    base: b.commit,
    archive: archived.commit,
    change: f.change,
    ref,
    manifestSha256: plan.identity.manifestSha256,
    adoptionSha256: hashBytes(d.read('.architecture/adoption.json'))
  };
  const application = {
    base: d.commit,
    head: d.commit,
    policy: d.commit,
    tree: d.tree,
    mode: 'full',
    uncached: true,
    change: null,
    schema: next.evidence.schema,
    database: next.evidence.database,
    tasks: [{ id: 'clinic:behavior', exit: 0, status: 'passed' }],
    verdict: { exit: 0 }
  };
  const receipts = {
    beforeArchive,
    afterArchive,
    baseline: next,
    replay: structuredClone(next),
    application,
    joined: {
      base: d.commit,
      head: d.commit,
      tree: d.tree,
      policyOrigin: archived.commit,
      exit: 0,
      schemaSha256: a.manifest.catalog.schemaSha256,
      migrationSha256: next.evidence.schema.migration.sha256,
      effectivePolicySha256: next.input.effectivePolicySha256,
      change: null,
      transition: null
    }
  };
  const args = {
    base: b.commit,
    preArchive: before.commit,
    archive: archived.commit,
    decision: d.commit,
    change: f.change,
    ref,
    authorization: auth,
    verify: () => receipts
  };
  for (const [name, argsOverride, message] of [
    [
      'application used other schema',
      { verify: () => ({ ...receipts, application: { ...application, schema: { version: 0 } } }) },
      /application observations/
    ],
    [
      'absent target approval',
      { authorization: { ...auth, adoptionSha256: digest('other-grant') } },
      /target-side/
    ],
    [
      'one archive result reused',
      { verify: () => ({ ...receipts, afterArchive: beforeArchive }) },
      /successful archive/
    ],
    [
      'candidate-only archive evidence',
      {
        verify: () => ({
          ...receipts,
          afterArchive: { ...afterArchive, evidence: { ...afterArchive.evidence, conformance: {} } }
        })
      },
      /committed decisions/
    ],
    [
      'missing required adapter',
      { verify: () => ({ ...receipts, baseline: { ...next, adapterResults: [] } }) },
      /adopted scope/
    ],
    [
      'different migration inventory',
      {
        verify: () => {
          const wrong = structuredClone(afterArchive);
          wrong.evidence.schema.migration.inputs.pop();
          return { ...receipts, afterArchive: wrong };
        }
      },
      /adopted scope/
    ],
    [
      'missing Nx task',
      { verify: () => ({ ...receipts, application: { ...application, tasks: [] } }) },
      /uncached/
    ],
    [
      'incomplete replay',
      { verify: () => ({ ...receipts, replay: { ...next, evidence: { ...next.evidence, other: true } } }) },
      /replay differs/
    ]
  ])
    await t.test(name, async () => {
      await assert.rejects(adopt({ ...args, ...argsOverride }), message);
      assert.equal(git(f.dir, 'rev-parse', ref), b.commit);
    });
  await t.test('a concurrent target advance prevents the update', async () => {
    await assert.rejects(
      adopt({
        ...args,
        verify: () => {
          git(f.dir, 'update-ref', ref, before.commit, b.commit);
          return receipts;
        }
      }),
      /lock ref|expected/
    );
    assert.equal(git(f.dir, 'rev-parse', ref), before.commit);
    git(f.dir, 'update-ref', ref, b.commit, before.commit);
  });
  assert.equal((await adopt(args)).decision, d.commit);
  assert.equal(git(f.dir, 'rev-parse', ref), d.commit);
  await assert.rejects(adopt(args), /target has moved/);
});
