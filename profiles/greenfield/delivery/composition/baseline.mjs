import { isDeepStrictEqual as same } from 'node:util';

const settings = '.architecture/delivery.json';
const adoption = '.architecture/adoption.json';
const project = '.architecture/project.json';
function requireValue(value, message) {
  if (!value) throw Error(message);
}

function firstAdoption(healthy, policy, changed) {
  const prior = healthy.json(project);
  const next = policy.json(project);
  const previousPaths = prior.greenfield.protectedInputs;
  const paths = next.greenfield.protectedInputs;
  requireValue(
    previousPaths.every((path) => paths.includes(path)),
    'First opt-in removed a protected input',
  );
  const comparable = structuredClone(next);
  comparable.greenfield.protectedInputs = previousPaths;
  requireValue(same(prior, comparable), 'First opt-in changed existing architecture rules');
  const config = policy.json(settings);
  const allowed = new Set([
    settings,
    adoption,
    project,
    'package.json',
    'package-lock.json',
    config.compositionVerifier?.qualification,
    '.architecture/delivery-sources.json',
    'nx.json',
    'project.json',
    '.architecture/nx-tasks.json',
  ]);
  for (const workspace of prior.greenfield.workspaces)
    allowed.add(workspace.manifest.slice(0, -'package.json'.length) + 'project.json');
  requireValue(
    paths.filter((path) => !previousPaths.includes(path)).every((path) => allowed.has(path)),
    'Unsupported new protected input during first opt-in',
  );
  const sourceManifest = '.architecture/delivery-sources.json';
  const tools = paths.includes(sourceManifest) ? policy.json(sourceManifest) : {};
  for (const [path, digest] of Object.entries(tools)) {
    requireValue(
      (path === 'scripts/release-build.mjs' || /^\.github\/workflows\/[a-zA-Z0-9_-]+\.ya?ml$/.test(path)) &&
        /^[a-f0-9]{64}$/.test(digest),
      'Unsupported delivery tooling binding ' + path,
    );
    allowed.add(path);
  }
  requireValue(
    changed.every((path) => allowed.has(path)),
    'First opt-in includes business code or unrelated files',
  );
  for (const path of changed.filter(
    (path) => ![adoption, project, 'package.json', 'package-lock.json'].includes(path),
  ))
    requireValue(paths.includes(path) || Object.hasOwn(tools, path), 'First opt-in did not protect ' + path);
  const oldPackage = healthy.json('package.json'),
    newPackage = policy.json('package.json');
  const version = newPackage.devDependencies?.nx;
  const scripts = { ...oldPackage.scripts };
  if (Object.hasOwn(newPackage.scripts, 'delivery:build')) {
    requireValue(
      Object.hasOwn(tools, 'scripts/release-build.mjs') &&
        newPackage.scripts['delivery:build'] === 'npm run build && node scripts/release-build.mjs',
      'Unsupported initial delivery build',
    );
    scripts['delivery:build'] = newPackage.scripts['delivery:build'];
  }
  requireValue(
    /^24\.\d+\.\d+$/.test(version) &&
      !oldPackage.devDependencies?.nx &&
      same(
        { ...oldPackage, scripts, devDependencies: { ...oldPackage.devDependencies, nx: version } },
        newPackage,
      ),
    'First opt-in may only add an exact Nx 24 development dependency',
  );
  const oldLock = healthy.json('package-lock.json'),
    newLock = policy.json('package-lock.json');
  requireValue(
    oldLock.lockfileVersion === 3 &&
      newLock.lockfileVersion === 3 &&
      newLock.packages?.['node_modules/nx']?.version === version,
    'First opt-in requires the exact locked Nx dependency',
  );
  const oldRoot = oldLock.packages[''];
  requireValue(
    same({ ...oldRoot, devDependencies: { ...oldRoot.devDependencies, nx: version } }, newLock.packages['']),
    'First opt-in changed existing root lock guarantees',
  );
  for (const [name, entry] of Object.entries(oldLock.packages))
    if (name)
      requireValue(
        same(entry, newLock.packages[name]),
        'First opt-in changed existing locked package ' + name,
      );
  for (const [name, entry] of Object.entries(newLock.packages))
    if (!Object.hasOwn(oldLock.packages, name))
      requireValue(entry.dev === true, 'First opt-in added a production dependency ' + name);
}

// The policy may remain the same for many releases. When newer than healthy it must
// have an explicitly supported, reviewed metadata delta. Application bytes never enter here.
export function selectBasis({ api, git, healthy, policy, source, validateAdoption, report, reportFailure }) {
  api.verifyPin(healthy);
  api.verifyPin(policy);
  api.ancestor(healthy.commit, source.commit);
  api.ancestor(policy.commit, source.commit);
  if (healthy.commit === policy.commit) return healthy;
  const common = git('.', ['merge-base', healthy.commit, policy.commit]);
  if (common === policy.commit) {
    api.samePolicy(policy, healthy);
    return healthy;
  }
  requireValue(common === healthy.commit, 'Trusted policy diverged from the healthy baseline');
  const changed = git('.', ['diff', '--name-only', '-z', healthy.commit, policy.commit])
    .split('\0')
    .filter(Boolean)
    .sort();
  if (healthy.entries.has(settings)) {
    requireValue(
      same(changed, [adoption, settings]),
      'The separate policy checkpoint must contain only an adopted mode switch',
    );
    const previous = healthy.json(settings),
      next = policy.json(settings);
    validateAdoption(healthy, previous.releaseMode);
    requireValue(
      previous.releaseMode !== next.releaseMode && same({ ...previous, releaseMode: next.releaseMode }, next),
      'A mode switch cannot change pins or other settings',
    );
  } else {
    firstAdoption(healthy, policy, changed);
    report.previousBaseline = api.original(healthy.commit, healthy.commit, null);
    reportFailure('previous healthy application', report.previousBaseline.verdict);
  }
  const oldReceipt = healthy.json(adoption),
    newReceipt = policy.json(adoption);
  requireValue(
    oldReceipt.origin !== newReceipt.origin && oldReceipt.id !== newReceipt.id,
    'Policy transition requires a new adoption',
  );
  for (const field of ['deltas', 'hard', 'exceptions'])
    requireValue(same(oldReceipt[field], newReceipt[field]), 'Policy transition changed ' + field);
  api.ancestor(healthy.commit, newReceipt.origin);
  return policy;
}
