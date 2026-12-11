// These decisions belong only to the disposable qualification repository produced by the caller.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { commit, git, json, put, sha } from '../../../scripts/history.mjs';

const sum = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (project, path) => JSON.parse(readFileSync(join(project, path)));
const fileHash = (project, path) => sum(readFileSync(join(project, path)));
const checkerModule = (checker, file) =>
  import(pathToFileURL(join(checker, 'node_modules/architecture-harness/dist/driver', file)));

export function approveEnrollment(
  project,
  change = 'confirm-enrollment',
  feature = {
    capability: 'enrollment',
    id: 'atomic-enrollment',
    title: 'Confirm an enrollment and its pass',
    purpose: 'Give a reader an enrollment and pass together on an accepted request.',
    requirement:
      'The registry SHALL confirm a new enrollment only after the access module commits its pass in the same PostgreSQL transaction.',
    scenario: 'An enrollment is confirmed',
    when: 'a reader submits a valid request',
    then: 'a fresh reader observes one enrollment and one pass. A fault after either write leaves neither.'
  }
) {
  const acceptedApplication = git(project, 'rev-parse', 'HEAD');
  const decisions = 'architecture/decisions/' + change;
  const dir = 'openspec/changes/' + change;
  const spec = 'specs/' + feature.capability + '/spec.md';
  const heading = 'Requirement: ' + feature.title;
  put(
    project,
    dir + '/' + spec,
    `## Purpose\n\n${feature.purpose}\n\n## ADDED Requirements\n\n### ${heading}\n\n${feature.requirement}\n\n#### Scenario: ${feature.scenario}\n\n- **WHEN** ${feature.when}\n- **THEN** ${feature.then}\n`
  );
  const obligation = { id: feature.id, version: 1 };
  const inventory = dir + '/obligations.json';
  json(project, inventory, {
    change,
    acceptedApplication,
    obligations: [{ ...obligation, selectors: [spec + '#' + heading] }]
  });
  const designCommit = commit(project, 'Specify the synthetic enrollment outcome');
  const reviewPath = decisions + '/design-review.json';
  json(project, reviewPath, { role: 'independent reviewer', verdict: 'approved', designCommit });
  const review = commit(project, 'Review the synthetic enrollment design');
  json(project, decisions + '/approval.json', {
    authority: 'maintainer',
    decision: 'approved',
    change,
    designCommit,
    independentReview: { commit: review, path: reviewPath },
    inventory: { commit: designCommit, path: inventory, sha256: fileHash(project, inventory) },
    obligations: [obligation]
  });
  put(project, '.architecture/active-change', change + '\n');
  return commit(project, 'Approve the synthetic enrollment obligations');
}

export async function authorizeTransition(project, options) {
  const {
    checker,
    change,
    approvalCommit,
    store,
    directory,
    ordered,
    catalog,
    history,
    qualification,
    expectedPrivileges,
    bindings,
    migrations
  } = options;
  assert.equal(git(project, 'rev-parse', 'HEAD'), approvalCommit);
  const { changedPointers } = await checkerModule(checker, 'transition.js');
  const origin = read(project, '.architecture/adoption.json').origin;
  const files = [];
  for (const [path, content] of Object.entries(bindings)) {
    const old = readFileSync(join(project, path));
    files.push({
      path,
      kind: 'binding',
      mode: '100644',
      beforeSha256: sum(old),
      sha256: sum(content),
      content,
      pointers: changedPointers(JSON.parse(old), JSON.parse(content))
    });
  }
  for (const path of ordered.filter((p) => Object.hasOwn(migrations, p))) {
    assert.equal(existsSync(join(project, path)), false);
    const content = migrations[path];
    files.push({
      path,
      kind: 'migration',
      mode: '100644',
      beforeSha256: null,
      sha256: sum(content),
      content
    });
  }
  assert.equal(files.length, Object.keys(bindings).length + Object.keys(migrations).length);
  const root = 'architecture/transitions/' + change;
  const manifest = {
    version: 1,
    change,
    origin,
    approvalCommit,
    store,
    directory,
    ordered,
    catalog,
    history,
    qualification,
    expectedPrivileges,
    files
  };
  json(project, root + '/manifest.json', manifest);
  const packageCommit = commit(project, 'Stage the reviewed enrollment inputs outside executable paths');
  const manifestSha256 = fileHash(project, root + '/manifest.json');
  json(project, root + '/review.json', {
    decision: 'approved',
    reviewer: 'fixture-reviewer',
    packageCommit,
    manifestSha256
  });
  const reviewCommit = commit(project, 'Review the synthetic schema and ownership transition');
  const obligations = read(project, 'architecture/decisions/' + change + '/approval.json').obligations;
  json(project, '.architecture/transition.json', {
    version: 1,
    change,
    origin,
    approvalCommit,
    packageCommit,
    reviewCommit,
    reviewSha256: fileHash(project, root + '/review.json'),
    manifestSha256,
    obligations,
    maintainer: 'fixture-owner'
  });
  const base = commit(project, 'Authorize the package from the fixture target');
  return { base, change, approvalCommit, packageCommit, manifestSha256, manifest };
}

export async function implementTransition(project, authorization, writeSources) {
  assert.equal(git(project, 'rev-parse', 'HEAD'), authorization.base);
  await writeSources(project);
  for (const file of authorization.manifest.files) put(project, file.path, file.content);
  return commit(project, 'Implement the accepted synthetic enrollment design');
}

export async function closeTransition(project, options) {
  const { authorization: a, implementation, checker, run, receipts, ref } = options;
  const { base, change } = a,
    decisions = 'architecture/decisions/' + change,
    active = 'openspec/changes/' + change;
  const { portableReport } = await checkerModule(checker, 'lifecycle.js');
  const capture = async (stage, head) => {
    const report = await run(stage, base, head, change);
    assert.equal(report.verdict.exit, 0, JSON.stringify(report.verdict));
    assert.deepEqual([report.change, report.input.baseCommit, report.input.headCommit], [change, base, head]);
    return report;
  };
  assert.equal(git(project, 'rev-parse', 'HEAD'), implementation);
  const report = portableReport(await capture('check', implementation));
  json(project, decisions + '/evidence.json', report);
  const evidence = commit(project, 'Record actual portable enrollment verification');
  const warnings = options.warnings ?? {};
  for (const id of report.verdict.warnings) assert.ok(warnings[id]?.trim(), 'Supply a disposition for ' + id);
  const acceptedValue = {
    store: a.manifest.store,
    migrations: a.manifest.ordered,
    manifestSha256: a.manifestSha256,
    businessSchemaSha256: a.manifest.catalog.businessSchemaSha256
  };
  const modelValues = [{ pointer: '/enrollment', value: acceptedValue }];
  json(project, decisions + '/verdict.json', {
    role: 'independent conformance reviewer',
    reviewer: 'fixture-reviewer',
    verdict: 'conforms',
    implementation,
    evidence,
    approval: a.approvalCommit,
    reportSha256: sha(report),
    modelValues,
    warnings,
    reason: 'The synthetic enrollment satisfied its approved transaction and schema controls.'
  });
  const verdict = commit(project, 'Review the synthetic enrollment implementation');
  await capture('accept-readiness', verdict);
  json(project, decisions + '/acceptance.json', { role: 'maintainer', decision: 'accepted', verdict });
  const acceptance = commit(project, 'Accept the independently checked synthetic enrollment');
  const path = 'architecture/model.json';
  json(project, path, {
    ...(existsSync(join(project, path)) ? read(project, path) : {}),
    approval: a.approvalCommit,
    verdict,
    acceptance,
    reason: 'Adopt the reviewed enrollment and pass as one outcome.',
    enrollment: acceptedValue
  });
  const model = commit(project, 'Record the accepted enrollment and catalog');
  json(project, active + '/model-sync.json', { change, model: { path, commit: model } });
  const preArchive = commit(project, 'Link the accepted model to its OpenSpec change');
  const before = await capture('archive', preArchive);
  json(receipts, 'before-archive.json', before);
  const output = execFileSync('openspec', ['archive', change, '--yes', '--json'], {
    cwd: project,
    encoding: 'utf8'
  });
  assert.equal(JSON.parse(output).archive.specsUpdated, true);
  const archive = commit(project, 'Archive the synthetic enrollment specification');
  json(receipts, 'after-archive.json', await capture('archive', archive));
  const adoption = read(project, '.architecture/adoption.json');
  json(project, '.architecture/adoption.json', {
    ...adoption,
    origin: archive,
    schemaTransition: {
      change,
      manifestSha256: a.manifestSha256,
      packageCommit: a.packageCommit,
      archived: archive,
      decisionCommit: base
    }
  });
  rmSync(join(project, '.architecture/transition.json'));
  rmSync(join(project, '.architecture/active-change'));
  const decision = commit(project, 'Consume the synthetic transition on the new baseline');
  const grant = {
    version: 1,
    authority: 'maintainer',
    decision: 'adopt',
    base,
    archive,
    change,
    ref,
    manifestSha256: a.manifestSha256,
    adoptionSha256: fileHash(project, '.architecture/adoption.json')
  };
  return { base, preArchive, archive, decision, change, ref, authorization: grant };
}
