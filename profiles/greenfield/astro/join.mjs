import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { matchesGlob, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { usesSchemaPlan, schemaReceipt } from '../start/schema.mjs';
import { verifySchemaPair } from '../transitions/join.mjs';
import { navigationJoin, navigationRequired } from '../delivery/nx/navigation-proof.mjs';
import { artifactDigest } from '../delivery/nx/artifact.mjs';

// The public site and the admin are separate deliverables in a mixed project.
function storefrontProof(application, profile, policy, site) {
  const target = policy.project + ':' + policy.storefrontEvidenceTarget;
  const ranSite = application?.tasks?.some(t => t.id === target);
  if (!site) {
    if (ranSite || application?.storefront ||
        (profile === 'greenfield-astro@0.1.0' && application?.mode === 'full'))
      throw Error('Missing required storefront artifact');
    return null;
  }
  if (!ranSite) throw Error('Missing executed storefront target');
  if (!application.storefront || application.storefront.artifactSha256 !== artifactDigest(site))
    throw Error('Served storefront artifact mismatch');
  const first = application.storefront.firstScreen;
  if (
    !first?.browser ||
    !Array.isArray(first.viewport) ||
    first.viewport.length !== 2 ||
    !first.viewport.every((n) => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(first.initialJavaScriptBytes) ||
    first.initialJavaScriptBytes < 0 ||
    !first.hero?.url ||
    first.hero.initiator !== 'img' ||
    !Number.isFinite(first.hero.start) ||
    !Number.isSafeInteger(first.hero.bytes) ||
    first.hero.bytes <= 0
  )
    throw Error('Incomplete first-screen evidence');
  return { artifactSha256: application.storefront.artifactSha256, firstScreen: first };
}

export function verifyPair(project, base, head, application, harness, site, upgradeBaseline = false, admin) {
  const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
  if (![base, head].every((id) => /^[a-f0-9]{40}$/.test(id)))
    throw Error('Expected independent base and head commits');
  const tree = git('rev-parse', head + '^{tree}');
  const adoption = JSON.parse(git('show', base + ':.architecture/adoption.json'));
  const profile = JSON.parse(git('show', base + ':.architecture/project.json')).profile;
  const strict = usesSchemaPlan(project, base);
  const appBound=application?.base===base && application?.head===head && application?.policy===base && application?.tree===tree;
  const acceptedRunner=JSON.parse(git('show',base+':.architecture/runner.json'));
  const checkBound=harness?.input?.baseCommit===base && harness.input.headCommit===head &&
    harness.input.headTree===tree && harness.evidence?.adoption?.origin===adoption.origin &&
    harness.input.profile===profile && isDeepStrictEqual(acceptedRunner,harness.evidence?.installation) &&
    /^[0-9a-f]{64}$/.test(harness.input.effectivePolicySha256) &&
    harness.input.lockBlob===git('rev-parse',base+':'+JSON.parse(git('show',base+':.architecture/project.json')).runnerLock);
  if (!(profile === 'greenfield-astro@0.1.0' || (strict && profile === 'greenfield-typescript@0.1.0')))
    throw Error('Application and Harness revision or policy mismatch');
  const expected = strict ? schemaReceipt('plan', project, base, head) : null;
  const policy = expected?.nx ?? JSON.parse(git('show', base + ':.architecture/nx-tasks.json'));
  let navigation, storefront;
  if (expected?.navigation) {
    const b=expected.navigation;
    const scope={base,head,tree,workspace:b.workspace,contractSha256:b.contractSha256,effectivePolicySha256:expected.schema.effectivePolicySha256};
    const files=git('ls-tree','-r','--name-only','-z',head,'--',b.sourceRoot).split('\0').filter(p=>/\.[cm]?[jt]sx?$/.test(p)).sort();
    const packages=JSON.parse(git('show',head+':package-lock.json')).packages;
    let prefix=b.workspace,version;
    while(true) {
      version=packages[(prefix?prefix+'/':'')+'node_modules/react-router-dom']?.version;
      if(version || !prefix)break;
      prefix=prefix.split('/').slice(0,-1).join('/');
    }
    const changes=git('diff','--name-only','-z',base,head).split('\0').filter(Boolean);
    const required=navigationRequired(b.contract,changes,expected.nx.documentation,application?.mode==='full' || base===head || !appBound);
    navigation=navigationJoin(b,scope,expected.nx.project+':'+b.contract.target,appBound?application:null,checkBound && harness.input.effectivePolicySha256===scope.effectivePolicySha256?harness:null,admin,{files,version},required);
    try {
      storefront = storefrontProof(application, profile, policy, site);
    } catch {
      throw Object.assign(Error('Incomplete storefront evidence'), {
        exitCode: 2, navigation, storefront: { status: 'gap', reason: 'storefront-evidence' },
      });
    }
    if(navigation.exit || application?.verdict?.exit || harness?.verdict?.exit) {
      const statuses=[navigation.exit, application?.verdict?.exit, harness?.verdict?.exit];
      const exitCode=statuses.some(v=>v!==0 && v!==1)?2:1;
      throw Object.assign(Error('React navigation verification failed'),{exitCode,navigation});
    }
  } else if (admin || application.navigation || harness.evidence?.navigation) throw Error('Unbound navigation evidence');
  if (!appBound || !checkBound) throw Error('Application and Harness revision or policy mismatch');
  if (application.verdict?.exit !== 0 || harness.verdict?.exit !== 0 || harness.verdict.status !== 'pass')
    throw Object.assign(Error('Required verification failed'), {
      exitCode: [application.verdict?.exit,harness.verdict?.exit].every((v)=>v===0 || v===1) ? 1 : 2
    });
  if (
    upgradeBaseline &&
    (base !== head || harness.change !== null || harness.evidence.lifecycle?.stage !== 'baseline')
  )
    throw Error('A baseline join requires equal revisions and no selected feature');
  if (expected) verifySchemaPair(expected, application, harness, upgradeBaseline);
  const proof = expected
    ? {
        schemaSha256: expected.observed?.schemaSha256 ?? expected.schema.expected.schemaSha256,
        migrationSha256: expected.schema.migration.sha256,
        effectivePolicySha256: expected.schema.effectivePolicySha256,
        transition: expected.schema.transition,
        change: expected.change,
        tree,
      }
    : {};
  const target = policy.project + ':' + policy.storefrontEvidenceTarget;
  const ids = new Set(policy.targets.map((name) => policy.project + ':' + name));
  const tasks = application.tasks;
  if (
    (profile === 'greenfield-astro@0.1.0' && !ids.has(target)) ||
    !Array.isArray(tasks) ||
    !['none', 'affected', 'full'].includes(application.mode) ||
    new Set(tasks.map((t) => t.id)).size !== tasks.length ||
    tasks.some((t) => !ids.has(t.id) || !['cached', 'passed'].includes(t.status) || t.exit !== 0) ||
    (application.mode === 'none') !== (tasks.length === 0) ||
    (application.mode === 'full' && tasks.length !== ids.size)
  )
    throw Error('Incomplete application task evidence');
  if (application.mode === 'none') {
    const changed = git('diff', '--name-only', '-z', base, head).split('\0').filter(Boolean);
    if (
      !application.reason ||
      changed.some((p) => !policy.documentation.some((glob) => matchesGlob(p, glob)))
    )
      throw Error('Unverified empty application plan');
  }
  if (!navigation) storefront = storefrontProof(application, profile, policy, site);
  return {
    base,
    head,
    policyOrigin: adoption.origin,
    ...proof,
    ...(navigation && {navigation}),
    ...(storefront
      ? {effectivePolicySha256: harness.input.effectivePolicySha256, ...storefront}
      : {mode: application.mode, targets: tasks.map(t => t.id)}),
    exit: 0,
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [project, base, head, app, report, site, mode, admin] = process.argv.slice(2);
  try {
    console.log(
      JSON.stringify(
        verifyPair(
          project,
          base,
          head,
          JSON.parse(readFileSync(app)),
          JSON.parse(readFileSync(report)),
          site,
          mode === '--upgrade-baseline', admin,
        ),
      ),
    );
  } catch (error) {
    if (error.navigation) console.log(JSON.stringify({exit:error.exitCode,navigation:error.navigation,storefront:error.storefront}));
    process.stderr.write(error.message+'\n');
    process.exitCode = error.exitCode === 1 || error.status === 1 ? 1 : 2;
  }
}
