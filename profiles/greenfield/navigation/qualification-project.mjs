import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare as prepareStorefront } from '../astro/prepare.mjs';
import { bind as bindStorefront } from '../astro/settings.mjs';
import { commit, git, json, put } from '../../../scripts/history.mjs';

const here = fileURLToPath(new URL('./', import.meta.url));
const change = 'verify-staff-navigation';
const policyFile = '.architecture/project.json';
const read = (root, path) => JSON.parse(readFileSync(join(root, path)));
const run = (root, command, args) => execFileSync(command, args, { cwd: root, stdio: 'pipe', maxBuffer: 32 << 20 });

function adopt(project, name) {
  const origin = commit(project, 'Prepare synthetic ' + name + ' bindings');
  json(project, '.architecture/adoption.json', {
    origin, id: name, reviewer: 'fixture-reviewer', maintainer: 'fixture-owner', deltas: [], exceptions: [], hard: [],
  });
  return commit(project, 'Adopt the synthetic ' + name + ' baseline');
}

function pin(project, checker, layout) {
  if (layout === 'mixed') bindStorefront(project, checker, 'mixed');
  const policy = read(project, policyFile);
  policy.greenfield.toolchain = read(checker, 'toolchain.json');
  cpSync(join(checker, 'runner.json'), join(project, '.architecture/runner.json'));
  cpSync(join(checker, 'node_modules/architecture-harness/npm-shrinkwrap.json'), join(project, policy.runnerLock));
  for (const p of ['nx.json', 'project.json', '.architecture/nx-tasks.json'])
    if (!policy.greenfield.protectedInputs.includes(p)) policy.greenfield.protectedInputs.push(p);
  json(project, policyFile, policy);
  // Same public 001 migration and reviewed catalog as the library transition fixture.
  // schema prepare and the installed driver check these against the live database.
  const ownership = read(project, '.architecture/ownership.json');
  ownership.databaseSchema = {
    version: 1, schemaSha256: '62d2ce79419d9e22cdbb5fcc734fa74db4d9fbf1df5736d29faef019c38d1269',
    businessSchemaSha256: '543e5477dfc4064cbe7238e98f12d10c3996c8628d473a9e8e8cbc97d0ed9a0b',
  };
  json(project, '.architecture/ownership.json', ownership);
}

function targets(project, layout, navigation) {
  const def = read(project, 'project.json'), settings = read(project, '.architecture/nx-tasks.json');
  const names = ['contract', ...(layout === 'mixed' ? ['site-pages'] : [])];
  if (navigation) {
    names.push(navigation.target);
    def.targets[navigation.target] = {
      command: 'npm run build --workspace @library/web && node test/navigation/finish.mjs', inputs: ['web','shared','{workspaceRoot}/' + navigation.host,
        '{workspaceRoot}/test/navigation/**/*'], cache: false, outputs: ['{workspaceRoot}/' + navigation.build],
    };
  }
  def.targets = Object.fromEntries(names.map(name => [name, def.targets[name]]));
  settings.targets = names;
  settings.requiredFiles = Object.fromEntries(Object.entries(settings.requiredFiles).filter(([id]) => names.includes(id)));
  if (navigation) settings.requiredFiles[navigation.target] = [navigation.entry, navigation.routes, navigation.host];
  settings.affectedPaths.push('test/navigation/**/*');
  json(project, 'project.json', def);
  json(project, '.architecture/nx-tasks.json', settings);
}

function router(project) {
  const contract = read(here, 'contract.json');
  Object.assign(contract, { workspace: 'apps/web', entry: 'apps/web/src/main.tsx', routes: 'apps/web/src/routes.tsx',
    build: 'apps/web/dist', host: 'test/navigation/host.mjs' });
  contract.unknown = {path: contract.unknown.path, status: 404, type: 'text/plain'};
  const from = join(here, 'fixture');
  for (const file of ['index.html','vite.config.ts','src/main.tsx'])
    cpSync(join(from, 'apps/admin', file), join(project, 'apps/web', file));
  cpSync(join(from, 'guarded/routes.tsx'), join(project, contract.routes));
  const pkg = read(project, 'apps/web/package.json'), fixtureLock = read(from, 'package-lock.json');
  const lock = read(project, 'package-lock.json');
  pkg.dependencies['react-router-dom'] = fixtureLock.packages['apps/admin'].dependencies['react-router-dom'];
  lock.packages['apps/web'].dependencies = { ...pkg.dependencies };
  for (const name of ['react-router-dom','react-router','cookie','set-cookie-parser']) {
    const key = 'node_modules/' + name, pinned = fixtureLock.packages[key];
    assert.ok(pinned?.integrity);
    if (lock.packages[key]) assert.equal(lock.packages[key].integrity, pinned.integrity);
    else lock.packages[key] = pinned;
  }
  json(project, 'apps/web/package.json', pkg);
  json(project, 'package-lock.json', lock);
  put(project, contract.host, `import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { startFixture } from './server.mjs';
const seed = JSON.parse(readFileSync(new URL('./scenario.json', import.meta.url)));
const marker = (name) => createHash('sha256').update('navigation-qualification/' + name + '/' + seed.layout).digest('hex');
const server = await startFixture({
  port: Number(process.env.PORT), buildDir: process.env.ADMIN_BUILD_DIR,
  user: process.env.HARNESS_NAV_USER, password: process.env.HARNESS_NAV_PASSWORD,
  clientGuard: true, unknownType: 'text/plain',
  note: marker('note'),
  errorMarker: [marker('browser'), process.env.HARNESS_NAV_USER, process.env.HARNESS_NAV_PASSWORD].join(' '),
  faults: seed.faults
});
process.once('SIGTERM', () => server.close());
`);
  cpSync(join(from, 'scripts/host.mjs'), join(project, 'test/navigation/server.mjs'));
  put(project, 'test/navigation/finish.mjs', `import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const scenario = JSON.parse(readFileSync(new URL('./scenario.json', import.meta.url)));
if (scenario.failTarget) {
  const marker = name => createHash('sha256').update('navigation-qualification/' + name + '/' + scenario.layout).digest('hex');
  console.log(marker('browser'));
  console.error(marker('note'));
  process.exitCode = 7;
}
`);
  return contract;
}

function approve(project, baseline) {
  const dir = 'openspec/changes/' + change, decisions = 'architecture/decisions/' + change;
  const selector = 'specs/staff/spec.md#Requirement: Staff desk';
  put(project, dir + '/specs/staff/spec.md', '## Purpose\n\nStaff navigation qualification.\n\n## ADDED Requirements\n\n### Requirement: Staff desk\nThe application SHALL retain the staff destination.\n\n#### Scenario: Open a desk\n- **WHEN** staff opens a page\n- **THEN** it displays the requested desk.\n');
  json(project, dir + '/obligations.json', { change, acceptedApplication: baseline,
    obligations: [{id:'desk',version:1,selectors:[selector]}] });
  const design = commit(project, 'Describe a synthetic navigation task');
  json(project, decisions + '/design-review.json', { role:'independent reviewer',verdict:'approved',designCommit:design });
  const review = commit(project, 'Record independent synthetic design review');
  const file = dir + '/obligations.json';
  json(project, decisions + '/approval.json', {change,authority:'maintainer',decision:'approved',designCommit:design,
    independentReview:{commit:review,path:decisions+'/design-review.json'},
    inventory:{commit:design,path:file,sha256:createHash('sha256').update(readFileSync(join(project,file))).digest('hex')},
    obligations:[{id:'desk',version:1}]});
  put(project, '.architecture/active-change', change + '\n');
  return commit(project, 'Approve the synthetic navigation feature');
}

export function prepareNavigation(project, layout, checker) {
  if (layout === 'mixed') prepareStorefront(project, 'mixed');
  else execFileSync(process.execPath, [fileURLToPath(new URL('../delivery/nx/prepare.mjs', import.meta.url)), project]);
  pin(project, checker, layout);
  if (layout === 'mixed') {
    run(project,'npm',['ci','--ignore-scripts','--no-fund','--no-audit','--prefer-offline']);
    run(project,'npm',['run','contracts']);
  }
  targets(project, layout, null);
  const legacy = adopt(project,'navigation-opt-out');
  const contract = router(project);
  const ownership = read(project, '.architecture/ownership.json');
  ownership.externals.push('react-router-dom');
  json(project, '.architecture/ownership.json', ownership);
  json(project, 'test/navigation/scenario.json', {layout, faults:[]});
  const p = read(project, policyFile);
  p.greenfield.navigation = contract;
  p.required['EVD-01'].push('react-admin-navigation');
  json(project, policyFile, p);
  targets(project, layout, contract);
  const adopted = adopt(project, 'navigation-opt-in');
  const base = approve(project, adopted);
  const source = contract.routes;
  const received = readFileSync(join(project,source),'utf8').replace('Staff pages','Staff destinations');
  put(project, source, received);
  const passing = commit(project, 'Change the accessible navigation name in the routed application');
  json(project, 'test/navigation/scenario.json', {layout,faults:['asset-html']});
  const violation = commit(project, 'Exercise a single complete missing asset contradiction');
  json(project, 'test/navigation/scenario.json', {layout,failTarget:true,faults:['drop-returns','asset-html','browser-error']});
  const failing = commit(project, 'Exercise simultaneous asset and document failures in the synthetic host');
  for (const [label, sha] of Object.entries({legacy,base,passing,violation,failing}))
    git(project,'update-ref','refs/heads/navigation-'+label,sha);
  return {version:1,layout,legacy,base,passing,violation,failing,change,producer:read(checker,'runner.json').producer.revision};
}
