import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileAt, git, jsonAt, rev, same, digest } from './project.mjs';
import { releases, installRelease, versionOf } from './releases.mjs';
import { inspectUpgradeInputs } from './preflight.mjs';
import { proposalPath, prepareProposal } from './proposal.mjs';
import { baseline, prospective } from './verification.mjs';
import { adoptionPayload, recordReview, recordDecision, reviewContext, ownerStatement } from './decision.mjs';
import { authorityFile, decisionsFromGitHub, validateAuthority } from './hosted.mjs';

const project = process.cwd(),
  kit = fileURLToPath(new URL('../../../', import.meta.url)),
  temp = mkdtempSync(join(tmpdir(), 'harness-hosted-'));
try {
  const {
    BASE: base,
    HEAD: head,
    TARGET: branch,
    PR: pr,
    GITHUB_REPOSITORY: repository,
    HARNESS_POSTGRES_URL: adminUrl,
  } = process.env;
  if (![base, head].every((id) => /^[a-f0-9]{40}$/.test(id)) || !repository || !pr)
    throw Error('Missing immutable GitHub event');
  same(rev(project, 'HEAD'), base, 'Expected pristine checkout of event base');
  const authority = jsonAt(project, base, authorityFile);
  same(
    [authority.engine, authority.target],
    [rev(kit, 'HEAD'), branch],
    'Base has not authorized this upgrade engine and branch',
  );
  validateAuthority(
    authority,
    jsonAt(project, base, '.architecture/adoption.json'),
    rev(kit, 'HEAD'),
    branch,
  );
  const local = 'refs/heads/' + branch;
  git(project, ['check-ref-format', local]);
  const existing = git(project, ['for-each-ref', '--format=%(objectname)', local]).toString().trim();
  if (existing) same(existing, base, 'Local checkout differs from target');
  else git(project, ['update-ref', local, base, '0'.repeat(40)]);
  const version = jsonAt(project, head, proposalPath).target?.version;
  if (!['0.3.0', '0.3.1'].includes(version)) throw Error('Unrecognized upgrade target');
  const source = installRelease(kit, temp, versionOf(jsonAt(project, base, '.architecture/runner.json'))),
    target = installRelease(kit, temp, version);
  const result = await inspectUpgradeInputs({ project, branch, adminUrl, source, target });
  if (result.exit) throw Error('Original inputs cannot be upgraded');
  const candidate = await prepareProposal(project, result, source, target);
  git(project, ['merge-base', '--is-ancestor', candidate.origin, head]);
  const original = await baseline(project, base, source, target, adminUrl, join(temp, 'baseline'));
  const proof = await prospective(project, result, candidate, source, target, adminUrl, temp);
  if (head === candidate.origin)
    throw Error(
      'Independent review and exact owner decision are pending for prospective evidence ' + proof.sha256,
    );
  const reviewBytes = fileAt(
    project,
    head,
    'architecture/reviews/harness-upgrade-' + version + '.json',
  ).bytes;
  const context = reviewContext(project, result, candidate, proof.sha256);
  const review = recordReview(project, context, {
    value: JSON.parse(reviewBytes),
    bytes: reviewBytes,
    hash: digest(reviewBytes),
  });
  if (head === review.revision) throw Error('Exact owner decision is pending');
  const payload = adoptionPayload(project, context, review),
    statement = ownerStatement(context, review, payload);
  const authorityReceipts = decisionsFromGitHub(
    project,
    repository,
    pr,
    authority,
    candidate.origin,
    review.revision,
    review.digest,
    payload.sha256,
  );
  const decision = recordDecision(project, context, review, payload, { value: statement });
  same(decision, head, 'Event head differs from the authorized decision');
  const receipt = await baseline(project, decision, target, target, adminUrl, join(temp, 'adopted'));
  console.log(
    JSON.stringify({
      phase: 'hosted adoption',
      base,
      origin: candidate.origin,
      review: review.revision,
      decision,
      authorityReceipts,
      original,
      prospectiveSha256: proof.sha256,
      adoptionSha256: payload.sha256,
      receipt,
    }),
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = error.exit ?? 2;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
