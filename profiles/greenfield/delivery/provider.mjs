import { execFileSync } from 'node:child_process';
import { dirname, isAbsolute, basename } from 'node:path';
import { requireThat } from './policy.mjs';

export function provider(action, request) {
  const path = process.env.HARNESS_DEPLOY_PROVIDER;
  requireThat(path && isAbsolute(path), 'Set the absolute path of the trusted target adapter');
  let file = path,
    args = [action],
    input = request;
  const env = {
    PATH: process.env.PATH,
    HARNESS_DEPLOY_CREDENTIAL: process.env.HARNESS_DEPLOY_CREDENTIAL,
    HARNESS_TRIAL_URL: process.env.HARNESS_TRIAL_URL
  };
  const image = process.env.HARNESS_PROVIDER_IMAGE;
  if (process.env.GITHUB_ACTIONS && process.env.HARNESS_DEPLOY_CREDENTIAL)
    requireThat(image, 'Hosted deployment credentials require an isolated provider image');
  if (image) {
    requireThat(
      /^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/.test(image),
      'Pin the provider runtime by image digest'
    );
    file = 'docker';
    args = [
      'run',
      '--rm',
      '--init',
      '-i',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--tmpfs',
      '/tmp:rw,nosuid,nodev',
      '-v',
      dirname(path) + ':/provider:ro',
      '-e',
      'HARNESS_DEPLOY_CREDENTIAL'
    ];
    if (action === 'publish') {
      args.push('-v', request.archive + ':/input/release:ro');
      input = { ...request, archive: '/input/release' };
    }
    args.push('--entrypoint', '/provider/' + basename(path), image, action);
  }
  const output = execFileSync(file, args, {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env,
    cwd: '/',
    timeout: 120_000,
    maxBuffer: 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit']
  });
  return JSON.parse(output);
}
export function observation(request) {
  const live = provider('observe', request);
  requireThat(
    live.ready === true &&
      live.settled === true &&
      live.source === request.source &&
      live.digest === request.digest &&
      live.fence === request.fence,
    'Readiness, release identity or fencing generation mismatch'
  );
  const smoke = provider('smoke', request);
  requireThat(
    smoke.ok === true && smoke.source === request.source && smoke.digest === request.digest,
    'Public smoke did not observe the selected release'
  );
  return { source: live.source, digest: live.digest, fence: live.fence, smoke: true };
}
