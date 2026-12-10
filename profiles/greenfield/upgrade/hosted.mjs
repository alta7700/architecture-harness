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
  if (
    authority.engine !== engine ||
    authority.target !== branch ||
    authority.requiredStatus !== contextName ||
    ![authority.reviewer, authority.maintainer].every(
      (s) => typeof s === 'string' && /^[a-z\d][\w-]*(?:\[bot\])?$/i.test(s),
    ) ||
    authority.reviewer.toLowerCase() === authority.maintainer.toLowerCase()
  )
    throw Error('Missing target-side upgrade verifier or distinct trusted decision actors');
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
  if (!protection.strict || !protection.contexts?.includes(contextName))
    throw Error('Hosted target lacks the up-to-date required status ' + contextName);
  return { repository, authority, branch };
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
      ['pr', 'list', '--repo', repository, '--head', name, '--base', branch, '--json', 'url,headRefOid'],
      project,
    ),
  );
  if (prs.length > 1) throw Error('Ambiguous upgrade PR');
  if (prs.length) return prs[0].url;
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
  const pages = JSON.parse(
    gh(
      ['api', '--paginate', '--slurp', 'repos/' + repository + '/pulls/' + number + '/reviews?per_page=100'],
      project,
    ),
  );
  const reviews = pages.flat();
  function requireDecision(actor, sha, line) {
    const rows = reviews
      .filter(
        (r) =>
          r.user.login.toLowerCase() === actor.toLowerCase() &&
          r.commit_id === sha &&
          ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state),
      )
      .sort((a, b) => a.id - b.id);
    const latest = rows.at(-1);
    if (latest?.state !== 'APPROVED' || latest.body.trim() !== line)
      throw Error('Missing exact authenticated decision by ' + actor + ' on ' + sha);
    return latest.id;
  }
  // The PR author can be the project owner. GitHub allows an authenticated
  // owner decision in the PR conversation even when self-review is unavailable.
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
  const line = 'Harness adoption ' + review + ' ' + ownerHash;
  const decision = comments
    .filter(
      (c) =>
        c.user.login.toLowerCase() === authority.maintainer.toLowerCase() &&
        c.body.trim().startsWith('Harness adoption ' + review + ' '),
    )
    .sort((a, b) => a.id - b.id)
    .at(-1);
  if (decision?.body.trim() !== line) throw Error('Missing exact authenticated owner decision on ' + review);
  return {
    review: requireDecision(authority.reviewer, origin, 'Harness review ' + reviewHash),
    owner: decision.id,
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
