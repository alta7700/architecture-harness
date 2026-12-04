import { appendFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadLedger } from './ledger.mjs';
import { adoptedSettings, git, requireThat as must, sha } from './policy.mjs';

const project = process.argv[2] ?? 'project';
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const run = event.workflow_run;
const type = run?.event ?? process.env.GITHUB_EVENT_NAME;
const repo = process.env.GITHUB_REPOSITORY;
let ref, source, base, number;
if (type === 'pull_request') {
  number = run ? run.pull_requests?.[0]?.number : event.number;
  must(Number.isSafeInteger(number), 'Cannot establish the PR identity for this workflow run');
  const pr = run
    ? JSON.parse(execFileSync('gh', ['api', 'repos/' + repo + '/pulls/' + number], { encoding: 'utf8' }))
    : event.pull_request;
  must(pr.state === 'open' && pr.base.repo.full_name === repo, 'Closed or unrelated PR');
  ref = pr.base.ref;
  source = sha(pr.head.sha);
  base = sha(pr.base.sha);
  if (run) {
    must(
      pr.head.sha === run.head_sha && run.pull_requests[0].base.sha === base,
      'The PR revision pair has changed'
    );
  }
} else {
  must(type === 'push', 'Unsupported delivery event');
  ref = run ? run.head_branch : event.ref?.replace(/^refs\/heads\//, '');
  source = sha(run?.head_sha ?? event.after);
}
must(ref === 'dev' || /^release\/[\w-]+$/.test(ref), 'Ineligible verification branch');
if (run)
  must(
    run.repository.full_name === repo && run.path === '.github/workflows/delivery-application.yml',
    'Unexpected upstream workflow source'
  );
const state = loadLedger(project).state;
must(state, 'Initialize delivery settings before verifying a feature');
if (ref !== 'dev') must(state.mode === 'release', 'A release branch requires release mode');
if (!base)
  base =
    state.lanes[ref]?.source === source
      ? state.lanes[ref].base
      : (state.lanes[ref]?.source ?? state.environments.prod.healthy?.source ?? state.initial);
adoptedSettings(project, state.policy);
const info = {
  base,
  source,
  ref,
  policy: state.policy,
  baseline: state.environments.prod.healthy?.source ?? state.initial,
  type,
  target: ref === 'dev' ? 'dev' : 'test',
  number: number ?? ''
};
if (process.env.GITHUB_OUTPUT) {
  for (const [k, v] of Object.entries(info)) appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n');
}
console.log(JSON.stringify(info));
