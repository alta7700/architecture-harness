import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}
export function sha(value) {
  requireThat(typeof value === 'string' && /^[a-f0-9]{40}$/.test(value), 'Expected a full Git object ID');
  return value;
}
export function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function git(project, args, input) {
  return execFileSync('git', args, {
    cwd: project,
    encoding: 'utf8',
    input,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' },
    maxBuffer: 32 * 1024 * 1024
  }).trimEnd();
}
export function gitJson(project, ref, path) {
  return JSON.parse(git(project, ['show', sha(ref) + ':' + path]));
}
export function deliverySettings(value) {
  requireThat(
    value?.schemaVersion === 1 &&
      value.taskRunner === 'nx' &&
      ['simple', 'release'].includes(value.releaseMode),
    'Unsupported delivery settings'
  );
  return value;
}
export function adoptedSettings(project, policy) {
  const name = '.architecture/delivery.json';
  const decision = gitJson(project, policy, '.architecture/adoption.json');
  requireThat(
    decision.maintainer?.trim() &&
      decision.reviewer?.trim() &&
      decision.maintainer !== decision.reviewer &&
      decision.id?.trim(),
    'Missing independently adopted origin'
  );
  git(project, ['merge-base', '--is-ancestor', sha(decision.origin), sha(policy)]);
  const binding = gitJson(project, decision.origin, '.architecture/project.json');
  requireThat(binding.greenfield?.protectedInputs?.includes(name), 'delivery.json must be a protected input');
  for (const path of [name, '.architecture/project.json']) {
    requireThat(
      git(project, ['rev-parse', policy + ':' + path]) ===
        git(project, ['rev-parse', decision.origin + ':' + path]),
      'Re-adopt changed settings at a reviewed origin: ' + path
    );
  }
  return deliverySettings(gitJson(project, policy, name));
}
export function owner() {
  const actor = process.env.HARNESS_RELEASE_ACTOR;
  const owners = (process.env.HARNESS_RELEASE_OWNERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  requireThat(actor && owners.includes(actor), 'An authenticated release owner is required');
  return actor;
}
