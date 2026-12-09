// The remotely admitted project revision owns entry points which can select or waive checks.
import { adoptedSettings, git, gitJson, requireThat as must, sha } from './policy.mjs';
import { schemaReceipt, usesSchemaPlan } from '../start/schema.mjs';
const [project, policy, head] = process.argv.slice(2);
adoptedSettings(project, policy);
const decision = gitJson(project, policy, '.architecture/adoption.json');
const hard = [
  '.github/workflows/',
  '.github/actions/',
  '.architecture/nx-tasks.json',
  'nx.json',
  'project.json',
  'package.json',
  'package-lock.json',
  'scripts/',
  '.npmrc',
  '.nxignore',
  'biome.json'
];
const paths = new Set([
  ...hard,
  ...gitJson(project, policy, '.architecture/project.json').greenfield.workspaces.flatMap((w) => [
    w.config,
    w.manifest
  ])
]);
const approved = usesSchemaPlan(project,policy) ? schemaReceipt('plan',project,policy,head).approvedPaths : [];
for (const path of paths) {
  const changed = git(project, [
    'diff',
    '--no-ext-diff',
    '--name-only',
    sha(decision.origin),
    sha(head),
    '--',
    path
  ]);
  must(!changed || changed.split('\n').every(file => approved.includes(file)), 'Changed verification input requires reviewed adoption: ' + changed);
}
console.log('Verified delivery workflow and task inputs at the adopted origin.');
