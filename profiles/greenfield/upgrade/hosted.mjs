import { execFileSync } from 'node:child_process';
import { git, jsonAt, rev, same } from './project.mjs';

export const authorityFile = '.architecture/upgrade-authority.json';
export const contextName = 'architecture-harness/project';
export function remoteName(project) {
  const names = git(project, ['remote']).toString().trim().split('\n').filter(Boolean);
  if (!names.includes('origin')) throw Error('Attach the intended GitHub origin and request --pr again');
  const url = git(project, ['remote', 'get-url', 'origin']).toString().trim();
  const match = /^(?:git@github\.com:|https:\/\/github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(url);
  if (!match) throw Error('Expected a GitHub origin for PR publication');
  const push = git(project, ['remote', 'get-url', '--push', 'origin']).toString().trim();
  same(push, url, 'Separate origin push URL requires review');
  return match[1];
}
function gh(args, cwd) {
  try {
    return execFileSync('gh', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
    }).trim();
  } catch {
    throw Error('GitHub could not verify or publish the requested ' + args[0] + ' operation');
  }
}
export function hostedTarget(project, result, engine) {
  const repository = remoteName(project);
  const { base, ref } = result,
    branch = ref.slice('refs/heads/'.length);
  const listed = git(project, ['ls-remote', '--refs', 'origin', ref]).toString().trim();
  same(listed, base + '\t' + ref, 'Remote target differs from the verified local base');
  if (!git(project, ['ls-tree', base, '--', authorityFile]).length)
    throw Error(
      'Hosted publication requires a previously authorized 0.3.1 target-side verifier and a single required-status publisher; this legacy target has neither admission nor a passing upgrade status',
    );
  const adopted = jsonAt(project, base, '.architecture/adoption.json');
  const policy = jsonAt(project, adopted.origin, '.architecture/project.json');
  if (!policy.greenfield.protectedInputs.includes(authorityFile))
    throw Error('Upgrade authority is not protected by the adopted project');
  same(
    jsonAt(project, adopted.origin, authorityFile),
    jsonAt(project, base, authorityFile),
    'Unapproved change to status authority',
  );
  const workflows = git(project, ['ls-tree', '-r', '--name-only', base, '--', '.github/workflows'])
    .toString()
    .trim()
    .split('\n');
  if (workflows.some((path) => path !== '.github/workflows/architecture.yml'))
    throw Error(
      'Independent status publisher qualification is required for ' +
        workflows.filter((path) => path !== '.github/workflows/architecture.yml').join(', '),
    );
  const authority = jsonAt(project, base, authorityFile);
  validateAuthority(authority, adopted, engine, branch);
  const metadata = JSON.parse(gh(['api', 'repos/' + repository], project));
  same(metadata.default_branch, branch, 'Hosted target is outside the protected workflow trigger');
  const protection = JSON.parse(
    gh(
      [
        'api',
        'repos/' +
          repository +
          '/branches/' +
          encodeURIComponent(branch) +
          '/protection/required_status_checks',
      ],
      project,
    ),
  );
  const publisher = JSON.parse(gh(['api', 'apps/github-actions'], project));
  requireStatusPublisher(protection, publisher);
  return { repository, authority, branch };
}
export function requireStatusPublisher(protection, publisher) {
  const matches = protection.checks?.filter((check) => check.context === contextName);
  if (
    !protection.strict ||
    publisher.slug !== 'github-actions' ||
    !Number.isSafeInteger(publisher.id) ||
    matches?.length !== 1 ||
    matches[0].app_id !== publisher.id
  )
    throw Error(
      'Require the up-to-date ' + contextName + ' status from the GitHub Actions app on this target',
    );
}

export function publishPR(project, result, candidate, authorized, expectedRemote) {
  const { repository, branch } = authorized;
  const ref = candidate.ref,
    head = rev(project, ref),
    name = ref.slice('refs/heads/'.length);
  const remote = git(project, ['ls-remote', '--refs', 'origin', ref]).toString().trim().split(/\s/)[0];
  if (remote && remote !== head && remote !== expectedRemote) throw Error('Remote review branch diverged');
  if (remote !== head)
    git(project, ['push', '--force-with-lease=' + ref + ':' + (remote || ''), 'origin', head + ':' + ref]);
  const prs = JSON.parse(
    gh(
      [
        'pr',
        'list',
        '--repo',
        repository,
        '--head',
        name,
        '--base',
        branch,
        '--json',
        'url,headRefOid,isCrossRepository',
      ],
      project,
    ),
  );
  const existing = matchingPR(prs, head);
  if (existing) return existing.url;
  return gh(
    [
      'pr',
      'create',
      '--repo',
      repository,
      '--head',
      name,
      '--base',
      branch,
      '--title',
      'Adopt Harness ' + result.targetVersion,
      '--body',
      'Review the release pins, measured database schema and retained project policy in the upgrade proposal. The protected target independently verifies the approved decision.',
    ],
    project,
  );
}
export function matchingPR(prs, head) {
  const local = prs.filter((pr) => pr.isCrossRepository === false);
  if (local.length > 1) throw Error('Ambiguous upgrade PR');
  if (local.length) same(local[0].headRefOid, head, 'Published PR head differs from the verified review ref');
  return local[0];
}
export function validateAuthority(authority, adopted, engine, branch) {
  same(
    [authority.engine, authority.target, authority.requiredStatus],
    [engine, branch, contextName],
    'Missing base-controlled upgrade verifier for this branch',
  );
  for (const role of ['reviewer', 'maintainer']) {
    const actor = authority[role];
    if (
      !actor ||
      actor.projectActor !== adopted[role] ||
      !Number.isSafeInteger(actor.id) ||
      actor.id < 1 ||
      typeof actor.login !== 'string' ||
      !/^[a-z0-9][a-z0-9-]*(?:\[bot\])?$/i.test(actor.login)
    )
      throw Error('Missing adopted GitHub identity for ' + role);
  }
  if (
    authority.reviewer.id === authority.maintainer.id ||
    authority.reviewer.login.toLowerCase() === authority.maintainer.login.toLowerCase() ||
    adopted.reviewer === adopted.maintainer
  )
    throw Error('Distinct authenticated decision actors are required');
}

export function matchDecision(comments, actor, kind, revision, digest) {
  const prefix = 'Harness ' + kind + ' ' + revision + ' ';
  const row = comments
    .filter(
      (c) =>
        c.user?.id === actor.id &&
        c.user.login.toLowerCase() === actor.login.toLowerCase() &&
        c.body.trim().startsWith(prefix),
    )
    .sort((a, b) => a.id - b.id)
    .at(-1);
  if (row?.body.trim() !== prefix + digest)
    throw Error('Missing exact authenticated ' + kind + ' decision on ' + revision);
  return {
    actor: row.user.login,
    actorId: row.user.id,
    projectActor: actor.projectActor,
    commentId: row.id,
    revision,
    sha256: digest,
  };
}

export function verifyAuthoredComment(record, live, kind) {
  if (
    !live ||
    live.databaseId !== record.commentId ||
    live.author?.login.toLowerCase() !== record.actor.toLowerCase() ||
    live.body.trim() !== 'Harness ' + kind + ' ' + record.revision + ' ' + record.sha256 ||
    live.lastEditedAt !== null ||
    live.editor !== null ||
    live.includesCreatedEdit !== false
  )
    throw Error('Expected the original unedited ' + kind + ' decision from ' + record.actor);
  return record;
}

export function decisionsFromGitHub(
  project,
  repository,
  number,
  authority,
  origin,
  review,
  reviewHash,
  ownerHash,
) {
  if (!/^\d+$/.test(String(number))) throw Error('Invalid pull request number');
  // Issue conversation records can bind an immutable earlier revision throughout
  // a PR. Each decision is independently fetched from its authenticated account.
  const comments = JSON.parse(
    gh(
      [
        'api',
        '--paginate',
        '--slurp',
        'repos/' + repository + '/issues/' + number + '/comments?per_page=100',
      ],
      project,
    ),
  ).flat();
  function authored(actor, kind, revision, hash) {
    const record = matchDecision(comments, actor, kind, revision, hash);
    const nodeId = comments.find((c) => c.id === record.commentId).node_id;
    const query =
      'query($id:ID!){node(id:$id){... on IssueComment{databaseId body author{login} lastEditedAt editor{login} includesCreatedEdit}}}';
    const response = JSON.parse(
      gh(['api', 'graphql', '-f', 'query=' + query, '-f', 'id=' + nodeId], project),
    );
    return verifyAuthoredComment(record, response.data?.node, kind);
  }
  return {
    review: authored(authority.reviewer, 'review', origin, reviewHash),
    owner: authored(authority.maintainer, 'adoption', review, ownerHash),
  };
}

export function hostedWorkflow(template, job, engine) {
  if (!/^[a-f0-9]{40}$/.test(engine)) throw Error('Expected an immutable upgrade engine');
  const normal = " && !startsWith(github.event.pull_request.head.ref, 'harness/upgrade/')";
  const condition = '    if: github.event.pull_request.base.ref == github.event.repository.default_branch\n';
  if (template.split(condition).length !== 3 || !template.includes('    needs: verify\n'))
    throw Error('Unknown legacy status workflow');
  return template
    .replaceAll(condition, condition.trimEnd() + normal + '\n')
    .replace('  head-status:\n', job.replaceAll('HARNESS_UPGRADE_ENGINE', engine) + '\n  head-status:\n')
    .replace('    needs: verify\n', '    needs: [verify, upgrade]\n')
    .replace(
      'RESULT: ${{ needs.verify.result }}',
      "RESULT: ${{ startsWith(github.event.pull_request.head.ref, 'harness/upgrade/') && needs.upgrade.result || needs.verify.result }}",
    );
}
