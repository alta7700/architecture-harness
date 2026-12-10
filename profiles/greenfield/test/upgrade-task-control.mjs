// Build a historical project whose application check passes on its adopted
// runner and fails when the normal upgrade verifier runs it on the candidate.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { commit, json, put } from '../../../scripts/history.mjs';

const [source, output] = process.argv.slice(2).map((path) => resolve(path));
execFileSync('git', ['clone', '-q', '--single-branch', '-b', 'dev', '--no-local', source, output]);
execFileSync('git', ['remote', 'remove', 'origin'], { cwd: output });
const read = (file) => JSON.parse(readFileSync(join(output, file)));
const adoption = read('.architecture/adoption.json');
if (adoption.id !== 'neutral-021') throw Error('Expected the public historical 0.2.1 fixture');
const prior = read('.architecture/runner.json');
const project = read('project.json');
project.targets.domain.command = 'node scripts/upgrade-target-control.mjs && ' + project.targets.domain.command;
put(output, 'scripts/upgrade-target-control.mjs', [
  "import { readFileSync } from 'node:fs';",
  "const runner = JSON.parse(readFileSync('.architecture/runner.json'));",
  `if (runner.producer.revision !== '${prior.producer.revision}') {`,
  "  throw Error('Synthetic prospective application failure');",
  '}',
  '',
].join('\n'));
json(output, 'project.json', project);
const origin = commit(output, 'Define the controlled application task in the synthetic history');
json(output, '.architecture/adoption.json', { ...adoption, origin, id: 'neutral-task-control' });
console.log(commit(output, 'Record the controlled synthetic base'));
