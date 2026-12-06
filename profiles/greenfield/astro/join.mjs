import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artifactDigest } from './artifact.mjs';

export function verifyPair(project, base, head, application, harness, site) {
  const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
  if (![base, head].every((id) => /^[a-f0-9]{40}$/.test(id)))
    throw Error('Expected independent base and head commits');
  const tree = git('rev-parse', head + '^{tree}');
  const adoption = JSON.parse(git('show', base + ':.architecture/adoption.json'));
  if (
    application.base !== base ||
    application.head !== head ||
    application.policy !== base ||
    application.tree !== tree ||
    harness.input?.baseCommit !== base ||
    harness.input?.headCommit !== head ||
    harness.input?.headTree !== tree ||
    harness.evidence?.adoption?.origin !== adoption.origin ||
    harness.input?.profile !== 'greenfield-astro@0.1.0'
  )
    throw Error('Application and Harness revision or policy mismatch');
  if (application.verdict.exit || harness.verdict.exit) throw Error('Required verification failed');
  if (!application.storefront || application.storefront.artifactSha256 !== artifactDigest(site))
    throw Error('Served storefront artifact mismatch');
  return {
    base,
    head,
    policyOrigin: adoption.origin,
    effectivePolicySha256: harness.input.effectivePolicySha256,
    artifactSha256: application.storefront.artifactSha256,
    firstScreen: application.storefront.firstScreen,
    exit: 0
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [project, base, head, app, report, site] = process.argv.slice(2);
  console.log(
    JSON.stringify(
      verifyPair(project, base, head, JSON.parse(readFileSync(app)), JSON.parse(readFileSync(report)), site)
    )
  );
}
