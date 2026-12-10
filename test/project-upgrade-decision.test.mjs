import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitFiles, encode, portWorkflow, publishLocal } from '../profiles/greenfield/upgrade/proposal.mjs';
import {
  adoptionPayload,
  externalRecord,
  integrate,
  ownerStatement,
  recordDecision,
  recordReview,
} from '../profiles/greenfield/upgrade/decision.mjs';
import { digest } from '../profiles/greenfield/upgrade/project.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'harness-upgrade-decision-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const project = join(dir, 'project');
  mkdirSync(project);
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: project, encoding: 'utf8' },
    ).trim();
  git('init', '-qb', 'dev');
  mkdirSync(join(project, '.architecture'));
  const prior = {
    id: 'old',
    maintainer: 'owner',
    reviewer: 'reviewer',
    hard: [{ id: 'pinned' }],
    exceptions: [],
    deltas: [],
    acceptedApplication: 'prior',
  };
  writeFileSync(join(project, '.architecture/adoption.json'), encode(prior));
  git('add', '.');
  git('commit', '-qm', 'Initial fixture');
  const base = git('rev-parse', 'HEAD');
  const files = new Map([['input.json', { mode: '100644', bytes: encode({ release: 'new' }) }]]);
  const origin = commitFiles(project, base, files, 'Settings');
  const ref = 'refs/heads/harness/upgrade/dev/0.3.1',
    baseRef = 'refs/heads/dev';
  const context = {
    base,
    origin,
    reviewer: 'reviewer',
    maintainer: 'owner',
    target: '0.3.1',
    evidenceSha256: 'd'.repeat(64),
  };
  function record(name, value) {
    const path = join(dir, name),
      bytes = encode(value);
    writeFileSync(path, bytes);
    return externalRecord(project, path, digest(bytes));
  }
  const r = record('review', {
    ...context,
    role: 'reviewer',
    actor: 'reviewer',
    verdict: 'approve',
    date: '2026-12-10',
    reason: 'Reviewed the fixture',
  });
  const review = recordReview(project, context, r),
    payload = adoptionPayload(project, context, review);
  const owner = record('owner', ownerStatement(context, review, payload));
  const decision = recordDecision(project, context, review, payload, owner);
  return { project, git, baseRef, ref, base, origin, context, review, payload, owner, decision, r, prior };
}
test('exact independent records protect the decision payload and permit guarded local integration', (t) => {
  const { project, git, baseRef, ref, base, origin, context, review, payload, owner, decision, r, prior } =
    fixture(t);
  for (const key of ['hard', 'deltas', 'exceptions', 'acceptedApplication'])
    assert.deepEqual(JSON.parse(payload.bytes)[key], prior[key]);
  assert.throws(() => recordReview(project, { ...context, evidenceSha256: 'e'.repeat(64) }, r), /candidate/);
  assert.throws(
    () =>
      recordDecision(
        project,
        context,
        review,
        { ...payload, bytes: encode({ ...JSON.parse(payload.bytes), exceptions: [{}] }) },
        owner,
      ),
    /payload/,
  );
  assert.throws(
    () =>
      recordDecision(project, context, review, payload, {
        value: { ...owner.value, adoptionSha256: '0'.repeat(64) },
      }),
    /authorized/,
  );
  publishLocal(project, baseRef, base, ref, origin);
  publishLocal(project, baseRef, base, ref, origin);
  assert.throws(() => publishLocal(project, baseRef, base, ref, decision), /diverged/);
  writeFileSync(join(project, 'personal.txt'), 'preserved');
  writeFileSync(join(project, 'input.json'), 'collision');
  assert.throws(() => integrate(project, baseRef, base, decision), /collides/);
  assert.equal(git('rev-parse', 'HEAD'), base);
  rmSync(join(project, 'input.json'));
  integrate(project, baseRef, base, decision);
  assert.equal(git('rev-parse', 'HEAD'), decision);
  assert.equal(git('diff', '--cached', '--name-only'), '');
  assert.equal(git('diff', '--name-only'), '');
  assert.equal(readFileSync(join(project, 'personal.txt'), 'utf8'), 'preserved');
  assert.deepEqual(JSON.parse(readFileSync(join(project, 'input.json'))), { release: 'new' });
  assert.throws(() => integrate(project, baseRef, base, decision), /moved/);
});
test('a customization can survive a template update without changing status authority', () => {
  const workflow =
    'jobs:\n  application:\n    timeout-minutes: 50\n    steps:\n      - uses: actions/upload-artifact@pin\n  head-status:\n    permissions: { statuses: write }\n';
  const custom = workflow
    .replace('50', '55')
    .replace(
      '      - uses:',
      "      - name: Fixture notice\n        run: echo 'Collected fixture'\n      - uses:",
    );
  assert.equal(portWorkflow(workflow, custom, workflow.replace('@pin', '@pin'), 'file'), custom);
  assert.throws(
    () => portWorkflow(workflow, workflow.replace('statuses: write', 'contents: write'), workflow, 'file'),
    /head-status/,
  );
});
