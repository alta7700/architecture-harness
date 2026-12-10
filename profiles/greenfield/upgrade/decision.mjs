import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { commitFiles, encode } from './proposal.mjs';
import { digest, fileAt, git, jsonAt, rev, same } from './project.mjs';

const adoptionFile = '.architecture/adoption.json';
const sha256 = /^[a-f0-9]{64}$/;
export function externalRecord(project, path, hash) {
  if (!path || !sha256.test(hash) || !lstatSync(path).isFile())
    throw Error('Supply an external record and its independently received SHA-256');
  const rel = relative(realpathSync(project), realpathSync(path));
  if (!rel.startsWith('../') && !isAbsolute(rel))
    throw Error('Decision records must be obtained outside the checkout');
  const bytes = readFileSync(path);
  same(digest(bytes), hash, 'External decision digest mismatch');
  return { bytes, value: JSON.parse(bytes), hash };
}
export function reviewContext(project, result, candidate, proof) {
  const { base, ref } = result;
  const roots = git(project, ['rev-list', '--max-parents=0', base]).toString().trim().split('\n').sort();
  const prior = jsonAt(project, base, adoptionFile);
  return {
    project: digest(encode(roots)),
    targetRef: ref,
    base,
    origin: candidate.origin,
    obligations: { 'UPG-01': 2, 'UPG-02': 2, 'UPG-03': 2 },
    source: result.oldVersion,
    target: result.targetVersion,
    evidenceSha256: proof,
    reviewer: prior.reviewer,
    maintainer: prior.maintainer,
  };
}

export function recordReview(project, context, external) {
  const { date, reason } = external.value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !reason?.trim() || typeof reason !== 'string')
    throw Error('Missing review date or reason');
  same(
    external.value,
    { ...context, role: 'reviewer', actor: context.reviewer, verdict: 'approve', date, reason },
    'Review does not approve the verified candidate',
  );
  const path = 'architecture/reviews/harness-upgrade-' + context.target + '.json';
  if (git(project, ['ls-tree', context.origin, '--', path]).length)
    throw Error('Independent review path already exists');
  const revision = commitFiles(
    project,
    context.origin,
    new Map([[path, { bytes: external.bytes, mode: '100644' }]]),
    'Record independent review of ' + context.origin,
  );
  return { path, revision, digest: external.hash, date };
}
export function adoptionPayload(project, context, review) {
  const prior = jsonAt(project, context.base, adoptionFile);
  const previousAdoption = git(project, ['log', '-1', '--format=%H', context.base, '--', adoptionFile])
    .toString()
    .trim();
  const record =
    'Adopt Harness ' +
    context.target +
    ' settings at ' +
    context.origin +
    ' after independent review ' +
    review.revision +
    '.';
  const data = {
    ...prior,
    id: 'harness-' + context.target + '-' + context.origin.slice(0, 12),
    origin: context.origin,
    previousAdoption,
    reviewer: context.reviewer,
    maintainer: context.maintainer,
    date: review.date,
    independentReview: { commit: review.revision, path: review.path },
    reason: 'Upgrade the verifier on the accepted application.',
    decision: record,
    record,
  };
  const bytes = encode(data);
  return { bytes, sha256: digest(bytes) };
}
export function ownerStatement(context, review, payload) {
  return {
    ...context,
    role: 'maintainer',
    actor: context.maintainer,
    verdict: 'adopt',
    review: review.revision,
    reviewSha256: review.digest,
    adoptionSha256: payload.sha256,
  };
}
export function recordDecision(project, context, review, payload, external) {
  if (context.maintainer === context.reviewer)
    throw Error('Independent review and owner require distinct actors');
  same(
    external.value,
    ownerStatement(context, review, payload),
    'Owner has not authorized the exact adoption payload',
  );
  const expected = adoptionPayload(project, context, review);
  same(payload.bytes, expected.bytes, 'Unrecognized adoption payload');
  const mode = fileAt(project, context.base, adoptionFile).mode;
  return commitFiles(
    project,
    review.revision,
    new Map([[adoptionFile, { bytes: payload.bytes, mode }]]),
    'Adopt Harness ' + context.target + ' at ' + context.origin,
  );
}

export function integrate(project, baseRef, base, decision) {
  same(rev(project, baseRef), base, 'Target moved after adoption review');
  git(project, ['merge-base', '--is-ancestor', base, decision]);
  const checkouts = git(project, ['worktree', 'list', '--porcelain']).toString();
  if (!checkouts.split('\n').includes('branch ' + baseRef)) {
    git(project, ['update-ref', baseRef, decision, base]);
    return;
  }
  same(
    git(project, ['symbolic-ref', 'HEAD']).toString().trim(),
    baseRef,
    'Target is checked out in another worktree',
  );
  if (git(project, ['status', '--porcelain', '--untracked-files=no']).length)
    throw Error('Tracked target worktree or index has edits');
  const untracked = git(project, ['ls-files', '--others', '-z']).toString().split('\0').filter(Boolean);
  for (const p of git(project, ['diff', '--name-only', '-z', base, decision])
    .toString()
    .split('\0')
    .filter(Boolean))
    if (untracked.some((u) => u === p || u.startsWith(p + '/') || p.startsWith(u + '/')))
      throw Error('Untracked path collides with adoption: ' + p);
  // receive-pack holds the expected-old ref lock and uses Git's checked-out
  // branch update machinery to fast-forward the index and worktree together.
  git(project, [
    '-c',
    'receive.denyCurrentBranch=updateInstead',
    'push',
    '--no-verify',
    '--receive-pack=git -c core.hooksPath=/dev/null -c receive.denyCurrentBranch=updateInstead receive-pack',
    '--force-with-lease=' + baseRef + ':' + base,
    '--',
    resolve(project),
    decision + ':' + baseRef,
  ]);
  same(rev(project, baseRef), decision, 'Local target did not integrate the authorized decision');
}
