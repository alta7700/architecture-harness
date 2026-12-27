import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest, fileAt, git, jsonAt, regularPath, rev, same } from './project.mjs';
import { authorityFile, hostedWorkflow } from './hosted.mjs';
import { portableSchema } from './schema.mjs';
import { releases } from './releases.mjs';

export const encode = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n');
export const proposalPath = '.architecture/upgrades/proposal.json';
const zero = '0'.repeat(40);

export function commitFiles(project, parent, files, message) {
  const temp = mkdtempSync(join(tmpdir(), 'harness-index-'));
  try {
    const date = git(project, ['show', '-s', '--format=%cI', parent]).toString().trim();
    const env = {
      PATH: process.env.PATH,
      GIT_INDEX_FILE: join(temp, 'index'),
      GIT_AUTHOR_NAME: 'Architecture Harness',
      GIT_COMMITTER_NAME: 'Architecture Harness',
      GIT_AUTHOR_EMAIL: 'harness@example.invalid',
      GIT_COMMITTER_EMAIL: 'harness@example.invalid',
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
      GIT_NO_REPLACE_OBJECTS: '1',
    };
    const run = (args, input) => git(project, args, { env, input }).toString().trim();
    run(['read-tree', parent]);
    for (const [path, { mode, bytes }] of files) {
      regularPath(path);
      const blob = run(['hash-object', '-w', '--stdin'], bytes);
      run(['update-index', '--add', '--cacheinfo', mode + ',' + blob + ',' + path]);
    }
    return run(['commit-tree', run(['write-tree']), '-p', parent, '-m', message]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export function reviewBranch(baseRef, version) {
  return 'refs/heads/harness/upgrade/' + baseRef.slice('refs/heads/'.length) + '/' + version;
}

export function publishLocal(project, baseRef, base, ref, head, expected) {
  const existing = git(project, ['for-each-ref', '--format=%(refname) %(objectname)', ref]).toString().trim();
  if (existing === ref + ' ' + head) {
    same(rev(project, baseRef), base, 'Upgrade target moved');
    return;
  }
  if (existing && existing !== ref + ' ' + expected) throw Error('Review branch diverged: ' + ref);
  if (
    git(project, ['worktree', 'list', '--porcelain'])
      .toString()
      .split('\n')
      .includes('branch ' + ref)
  )
    throw Error('Review branch is checked out in a worktree');
  git(project, ['update-ref', '--stdin'], {
    input:
      'start\nverify ' +
      baseRef +
      ' ' +
      base +
      '\nupdate ' +
      ref +
      ' ' +
      head +
      ' ' +
      (expected ?? zero) +
      '\nprepare\ncommit\n',
  });
}

function render(kit, revision) {
  return fileAt(kit, revision, 'profiles/greenfield/astro/consumer.yml')
    .bytes.toString()
    .replaceAll('HARNESS_KIT_REVISION', revision);
}

// Preserve independently recognizable project customizations. Any template
// change outside these slots needs a semantic decision on its affected job.
export function portWorkflow(previous, committed, next, path) {
  const oldLines = previous.split('\n'),
    actual = committed.split('\n'),
    target = next.split('\n');
  let i = 0,
    j = 0,
    job;
  for (; i < oldLines.length; i++, j++) {
    const line = oldLines[i];
    if (/^  [\w-]+:$/.test(line)) job = line.trim().slice(0, -1);
    if (actual[j] === line) continue;
    if (
      ['architecture', 'application'].includes(job) &&
      /^    timeout-minutes: \d+$/.test(line) &&
      /^    timeout-minutes: ([1-9]\d?|[12]\d{2}|3[0-5]\d|360)$/.test(actual[j])
    ) {
      const match = target.indexOf('  ' + job + ':');
      const index = target.indexOf(line, match);
      if (index >= 0) {
        target[index] = actual[j];
        continue;
      }
    }
    // A literal diagnostic after the worker cannot change inputs, outputs or status authority.
    if (
      job === 'application' &&
      line.startsWith('      - uses: actions/upload-artifact@') &&
      /^      - name: [A-Za-z0-9 .-]+$/.test(actual[j]) &&
      /^        run: echo '[A-Za-z0-9 .-]+'$/.test(actual[j + 1]) &&
      actual[j + 2] === line
    ) {
      const index = target.indexOf(line, target.indexOf('  application:'));
      if (index >= 0) {
        target.splice(index, 0, actual[j], actual[j + 1]);
        j += 2;
        continue;
      }
    }
    throw Error('Workflow customization requires review: ' + path + ' job ' + (job ?? 'trigger/permissions'));
  }
  if (j !== actual.length) throw Error('Unclassified workflow addition: ' + path);
  return target.join('\n');
}

export async function prepareProposal(project, result, source, target) {
  const { base, ref } = result;
  if (result.exit !== 0) throw Error('Cannot prepare an incomplete proposal');
  const files = new Map(),
    diff = [];
  function replace(path, bytes, pointer, beforeValue, afterValue) {
    if (files.has(path)) throw Error('Conflicting upgrade path: ' + path);
    const current = fileAt(project, base, path);
    files.set(path, { mode: current.mode, bytes });
    diff.push({
      path,
      pointer,
      beforeSha256: digest(current.bytes),
      afterSha256: digest(bytes),
      before: beforeValue,
      after: afterValue,
    });
  }
  const policyFile = '.architecture/project.json';
  const policy = jsonAt(project, base, policyFile);
  replace('.architecture/runner.json', encode(target.runner), '', source.runner, target.runner);
  replace(policy.runnerLock, target.lock, '', digest(source.lock), digest(target.lock));
  replace(
    policyFile,
    encode({ ...policy, greenfield: { ...policy.greenfield, toolchain: target.toolchain } }),
    '/greenfield/toolchain',
    policy.greenfield.toolchain,
    target.toolchain,
  );
  const ownFile = policy.greenfield.ownership,
    ownership = jsonAt(project, base, ownFile);
  if (Object.hasOwn(ownership, 'databaseSchema')) throw Error('Existing schema binding requires review');
  replace(
    ownFile,
    encode({ ...ownership, databaseSchema: result.schema.databaseSchema }),
    '/databaseSchema',
    null,
    result.schema.databaseSchema,
  );
  const workflow = '.github/workflows/architecture.yml';
  const oldKit = releases[source.version].kit,
    newKit = releases[target.version].kit;
  let before = render(source.kit, oldKit),
    after = render(target.kit, newKit);
  if (git(project, ['ls-tree', base, '--', authorityFile]).length) {
    const authority = jsonAt(project, base, authorityFile),
      job = readFileSync(new URL('./hosted-job.yml', import.meta.url), 'utf8');
    before = hostedWorkflow(before, job, authority.engine);
    after = hostedWorkflow(after, job, authority.engine);
  }
  const text = portWorkflow(before, fileAt(project, base, workflow).bytes.toString(), after, workflow);
  replace(workflow, Buffer.from(text), '', oldKit, newKit);
  const paths = git(project, ['ls-tree', '-r', '--name-only', '-z', base])
    .toString()
    .split('\0')
    .filter(Boolean);
  async function inventory(distribution, configuration) {
    const { requirements } = await import(
      pathToFileURL(join(distribution.checker, 'node_modules/architecture-harness/dist/core/public.js'))
    );
    return requirements(configuration, paths).map(({ rule, check, scope, expected }) => ({
      rule,
      check,
      scope,
      inputSha256: digest(encode(expected)),
    }));
  }
  const oldInventory = await inventory(source, policy);
  const newInventory = await inventory(target, {
    ...policy,
    greenfield: { ...policy.greenfield, toolchain: target.toolchain },
  });
  const proposal = {
    schemaVersion: 1,
    phase: 'settings proposal',
    base,
    ref,
    priorOrigin: result.origin,
    source: { version: source.version, ...releases[source.version] },
    target: { version: target.version, ...releases[target.version] },
    diff,
    effectiveRules: {
      adoptedOrigin: result.origin,
      oldInventory,
      newInventory,
      affected: [
        {
          rule: 'OWN-01',
          before: 'adopted catalog and journal',
          after: 'verified migration, full and business catalog digests',
        },
        {
          rule: 'UOW-01',
          before: 'original transaction fixture',
          after: 'independent reader on measured original and proposed fixture',
        },
      ],
    },
    retained: { required: policy.required, budgets: policy.budgets },
    database: portableSchema(result.schema),
    observers: result.observers,
  };
  if (git(project, ['ls-tree', base, '--', proposalPath]).length)
    throw Error('Previous upgrade proposal requires a versioned successor');
  files.set(proposalPath, { mode: '100644', bytes: encode(proposal) });
  const origin = commitFiles(
    project,
    base,
    files,
    'Propose Harness ' + target.version + ' settings for ' + base,
  );
  return { origin, proposal, ref: reviewBranch(ref, target.version) };
}
