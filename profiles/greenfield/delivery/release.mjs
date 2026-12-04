import { parseArgs } from 'node:util';
import { createReadStream, realpathSync, readFileSync, statSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { adoptedSettings, git, hash, owner, readJson, requireThat as must, sha } from './policy.mjs';
import { loadLedger, remoteTip, saveLedger } from './ledger.mjs';
import { observation, provider } from './provider.mjs';

const strings = [
  'project',
  'policy',
  'baseline',
  'source',
  'ref',
  'operation',
  'application',
  'composition',
  'artifact',
  'build',
  'candidate',
  'intent',
  'target',
  'grant'
];
const {
  positionals: [action],
  values: v
} = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(strings.map((k) => [k, { type: 'string' }]))
});
const project = realpathSync(v.project ?? '.');
const environmentNames = ['dev', 'test', 'prod'];
const idPattern = /^[a-z0-9][a-z0-9-]{0,100}$/;
function featureSet(features) {
  must(Array.isArray(features), 'Missing feature inventory');
  const pairs = features
    .map(({ id, revision }) => {
      must(idPattern.test(id) && typeof id === 'string', 'Invalid feature ID');
      return [id, sha(revision)];
    })
    .sort(([a], [b]) => a.localeCompare(b, 'en'));
  must(new Set(pairs.map(([id]) => id)).size === pairs.length, 'Duplicate feature');
  return JSON.stringify(pairs);
}
function lane(ref, mode) {
  if (ref === 'dev') return 'dev';
  must(mode === 'release' && /^release\/[a-zA-Z0-9_-]+$/.test(ref), 'Ineligible delivery branch');
  return 'test';
}
function prodBase(state) {
  return state.environments.prod.healthy?.source ?? state.initial;
}
function exactGrant(grant, candidate, state) {
  return (
    grant &&
    grant.mode === state.mode &&
    grant.baseline === prodBase(state) &&
    grant.features === featureSet(candidate.features) &&
    (!grant.bound || grant.bound === candidate.key) &&
    (!grant.candidate || grant.candidate === candidate.key)
  );
}
function bindHealthyGrants(state) {
  const target = state.mode === 'simple' ? 'dev' : 'test';
  const env = state.environments[target];
  const candidate = state.candidates[env.healthy?.key];
  if (
    env.pending ||
    !candidate?.eligible ||
    candidate.policy !== state.policy ||
    candidate.baseline !== prodBase(state)
  )
    return;
  if (target === 'test' && candidate.ref !== state.activeRelease) return;
  for (const grant of Object.values(state.grants))
    if (!grant.bound && exactGrant(grant, candidate, state)) grant.bound = candidate.key;
}
function liveRequest(record) {
  return {
    target: record.target,
    operation: record.operation,
    source: record.source,
    digest: record.digest,
    fence: record.fence
  };
}
function active(state) {
  return Object.values(state.environments).some((entry) => entry.pending);
}
function markHealthy(state, record, observed) {
  const env = state.environments[record.target];
  env.healthy = { ...record, observed, at: new Date().toISOString() };
  env.pending = null;
  env.lastFailure = null;
  if (record.target === 'prod') state.activeRelease = null;
  else bindHealthyGrants(state);
}
function checkedRef(state, candidate) {
  must(remoteTip(project, 'refs/heads/' + candidate.ref) === candidate.source, 'Source branch has advanced');
  must(candidate.baseline === prodBase(state), 'Candidate uses a stale production baseline');
}
function candidateById(state) {
  must(/^[0-9a-f]{64}$/.test(v.candidate ?? ''), 'Supply the candidate key');
  const candidate = state.candidates[v.candidate];
  must(candidate, 'Unknown certified candidate');
  return candidate;
}
function releaseRecord(candidate, target, fence) {
  return {
    target,
    operation: randomUUID(),
    source: candidate.source,
    digest: candidate.digest,
    key: candidate.key,
    features: candidate.features,
    fence
  };
}
async function main() {
  const snapshot = loadLedger(project);
  const state = snapshot.state;
  if (action === 'status') return state ?? { status: 'uninitialized' };
  if (action === 'adopt') {
    const actor = owner();
    const settings = adoptedSettings(project, v.policy);
    const mode = settings.releaseMode;
    if (!state) {
      const initial = sha(v.baseline);
      const prod = remoteTip(project, 'refs/heads/prod');
      const environments = Object.fromEntries(
        environmentNames.map((n) => [n, { fence: 0, healthy: null, pending: null }])
      );
      if (prod) {
        must(prod === initial, 'The initial source must match existing prod');
        git(project, ['merge-base', '--is-ancestor', initial, v.policy]);
        const live = provider('observe', { target: 'prod' });
        must(
          live.source === initial &&
            /^sha256:[a-f0-9]{64}$/.test(live.digest) &&
            live.settled === true &&
            Number.isSafeInteger(live.fence),
          'Observe a settled live production baseline'
        );
        const record = {
          target: 'prod',
          source: initial,
          digest: live.digest,
          fence: live.fence,
          features: [],
          operation: 'initial',
          key: null
        };
        environments.prod = {
          fence: live.fence,
          pending: null,
          healthy: { ...record, observed: observation(record) }
        };
      } else {
        git(project, ['merge-base', '--is-ancestor', v.policy, initial]);
      }
      saveLedger(
        project,
        snapshot,
        {
          version: 1,
          initial,
          policy: v.policy,
          mode,
          environments,
          lanes: {},
          candidates: {},
          grants: {},
          activeRelease: null
        },
        'Initialize delivery by ' + actor
      );
    } else {
      must(
        !active(state) && !state.activeRelease,
        'Resolve the deployment or active release before adopting'
      );
      const healthy = state.environments.prod.healthy;
      must(
        healthy && remoteTip(project, 'refs/heads/prod') === healthy.source,
        'Confirm the deployed production baseline'
      );
      observation(liveRequest(healthy));
      git(project, ['merge-base', '--is-ancestor', state.policy, sha(v.policy)]);
      state.policy = v.policy;
      state.mode = mode;
      state.grants = {};
      saveLedger(project, snapshot, state, 'Adopt delivery policy ' + v.policy + ' by ' + actor);
    }
    return { mode, policy: v.policy };
  }
  must(state?.version === 1, 'Initialize the protected ledger first');
  if (action === 'baseline') {
    const last = state.lanes[v.ref];
    const applicationBase = last && last.source === v.source ? last.base : (last?.source ?? prodBase(state));
    return {
      applicationBase,
      baseline: prodBase(state),
      policy: state.policy,
      mode: state.mode,
      target: lane(v.ref, state.mode)
    };
  }
  if (action === 'register') {
    const composition = readJson(v.composition),
      app = readJson(v.application);
    const target = lane(v.ref, state.mode),
      source = sha(composition.source),
      baseline = prodBase(state);
    const tree = git(project, ['rev-parse', source + '^{tree}']);
    const previous = state.lanes[v.ref];
    const expectedBase = previous?.source === source ? previous.base : (previous?.source ?? baseline);
    must(
      app.base === expectedBase && app.head === source && app.tree === tree && app.verdict?.exit === 0,
      'The required application checks have not passed on this revision pair'
    );
    must(
      composition.verdict?.exit === 0 &&
        composition.tree === tree &&
        composition.baseline === baseline &&
        composition.mode === state.mode &&
        composition.policy === state.policy,
      'Invalid composition verdict for this production baseline'
    );
    must(
      remoteTip(project, 'refs/heads/' + v.ref) === source,
      'A newer branch revision is awaiting verification'
    );
    must(
      git(project, ['rev-parse', source + ':.architecture/delivery.json']) ===
        git(project, ['rev-parse', state.policy + ':.architecture/delivery.json']),
      'Candidate delivery settings differ from adoption'
    );
    const features = composition.features.map(({ id, revision }) => ({ id, revision }));
    featureSet(features);
    must(statSync(v.artifact).isFile() && statSync(v.artifact).size > 0, 'Missing immutable build output');
    const artifactHash = createHash('sha256');
    for await (const chunk of createReadStream(v.artifact)) artifactHash.update(chunk);
    const digest = 'sha256:' + artifactHash.digest('hex');
    if (v.build) {
      const build = readJson(v.build);
      must(
        build.source === source && build.tree === tree && build.digest === digest,
        'Build receipt differs from the verified tree or artifact'
      );
    }
    const key = hash(JSON.stringify([state.policy, baseline, v.ref, source, digest, featureSet(features)]));
    if (state.candidates[key]) return state.candidates[key];
    const archive = realpathSync(v.artifact);
    const stored = provider('publish', { archive, source, digest });
    must(stored.digest === digest, 'Registry failed to confirm the published artifact');
    const candidate = {
      key,
      ref: v.ref,
      target,
      source,
      tree,
      baseline,
      digest,
      features,
      mode: state.mode,
      policy: state.policy,
      eligible: composition.eligibleForProduction === true,
      applicationReport: hash(readFileSync(v.application)),
      compositionReport: hash(readFileSync(v.composition))
    };
    if (target === 'test') {
      must(!state.activeRelease || state.activeRelease === v.ref, 'Another release is active on test');
      state.activeRelease = v.ref;
    }
    state.lanes[v.ref] = { base: expectedBase, source };
    state.candidates[key] = candidate;
    saveLedger(project, snapshot, state, 'Certify ' + v.ref + ' ' + source);
    return candidate;
  }
  if (action === 'eligible') {
    const candidate = candidateById(state);
    const target = state.mode === 'simple' ? 'dev' : 'test';
    return {
      eligible:
        candidate.eligible &&
        candidate.policy === state.policy &&
        candidate.target === target &&
        state.environments[target].healthy?.key === candidate.key &&
        !state.environments[target].pending &&
        !state.environments.prod.pending &&
        Object.values(state.grants).some((g) => exactGrant(g, candidate, state))
    };
  }
  if (action === 'authorize') {
    const actor = owner(),
      request = readJson(v.intent);
    must(idPattern.test(request.id) && typeof request.id === 'string', 'Invalid authorization ID');
    const next = {
      actor,
      mode: state.mode,
      baseline: sha(request.baseline),
      features: featureSet(request.features),
      candidate: request.candidate ?? null
    };
    must(next.baseline === prodBase(state), 'Authorization baseline changed');
    if (next.candidate) {
      const selected = state.candidates[next.candidate];
      must(
        selected && exactGrant(next, selected, state) && selected.eligible,
        'Authorization contents differ from the accepted candidate'
      );
    }
    if (Object.hasOwn(state.grants, request.id)) {
      const { bound, ...original } = state.grants[request.id];
      must(
        JSON.stringify(original) === JSON.stringify(next),
        'This authorization already has different contents'
      );
    } else {
      state.grants[request.id] = { ...next, bound: null };
      bindHealthyGrants(state);
      saveLedger(project, snapshot, state, 'Authorize ' + request.id + ' by ' + actor);
    }
    return { grant: request.id, ...state.grants[request.id] };
  }
  if (action === 'abandon') {
    const actor = owner();
    must(state.activeRelease && v.ref === state.activeRelease, 'Select the active release');
    must(!active(state), 'An in-flight rollout must be fenced and observed first');
    state.activeRelease = null;
    saveLedger(project, snapshot, state, 'Close release ' + v.ref + ' by ' + actor);
    return { closed: v.ref };
  }
  must(environmentNames.includes(v.target), 'Select dev, test or prod');
  const env = state.environments[v.target];
  if (['reconcile', 'resume', 'recover'].includes(action)) {
    const actor = owner();
    const pending = env.pending;
    must(pending, 'No unresolved deployment for this environment');
    if (v.operation !== undefined)
      must(v.operation === pending.operation, 'The requested operation is no longer pending');
    const healthy = env.healthy;
    if (action === 'recover') must(healthy, 'No prior healthy artifact to recover');
    const chosen = action === 'recover' ? healthy : pending;
    const record = {
      ...chosen,
      target: v.target,
      fence: env.fence + 1,
      operation: randomUUID(),
      expectedProd: pending.expectedProd ?? pending.source
    };
    env.fence = record.fence;
    env.pending = record;
    saveLedger(project, snapshot, state, 'Reserve recovery fence for ' + v.target + ' by ' + actor);
    const request = liveRequest(record);
    const fenced = provider('fence', { ...request, previous: pending.operation });
    must(fenced.fence === request.fence && fenced.settled === true, 'Previous operation may still write');
    if (action === 'recover') {
      const compatible = provider('compatible', request);
      must(compatible.ok === true, 'Stored schema is incompatible with the prior artifact');
      provider('deploy', request);
    }
    if (action === 'resume') {
      const live = provider('observe', request);
      must(
        live.settled === true && live.fence === request.fence,
        'Cannot establish the settled live version'
      );
      const same = live.source === request.source && live.digest === request.digest;
      const previous = live.source === (healthy?.source ?? null) && live.digest === (healthy?.digest ?? null);
      must(same || previous, 'Observed target is neither the pending nor the prior healthy version');
      if (!same) {
        provider('migrate', request);
        provider('deploy', request);
      }
    }
    const observed = observation(request);
    const current = loadLedger(project);
    must(current.state.environments[v.target].pending?.operation === record.operation, 'Recovery superseded');
    markHealthy(current.state, record, observed);
    const prod =
      v.target === 'prod' && record.expectedProd !== record.source
        ? { before: record.expectedProd, after: record.source }
        : undefined;
    saveLedger(project, current, current.state, 'Confirm ' + action + ' of ' + v.target, prod);
    return record;
  }
  must(action === 'deploy' || action === 'auto', 'Unknown delivery operation');
  const candidate = candidateById(state),
    target = v.target;
  if (env.healthy?.key === candidate.key && !env.pending) {
    observation(liveRequest(env.healthy));
    return { status: 'already-healthy', ...env.healthy };
  }
  must(!env.pending, 'Unresolved deployment; reconcile the target before retrying');
  must(candidate.policy === state.policy && candidate.mode === state.mode, 'Delivery settings changed');
  checkedRef(state, candidate);
  let prod, grant;
  if (target === 'prod') {
    const from = state.mode === 'simple' ? 'dev' : 'test';
    const proven = state.environments[from];
    must(
      candidate.target === from && proven.healthy?.key === candidate.key && !proven.pending,
      'Candidate needs a healthy deployment on ' + from
    );
    must(from !== 'test' || state.activeRelease === candidate.ref, 'Release is no longer active');
    if (action === 'auto') {
      grant = Object.keys(state.grants).find((k) => exactGrant(state.grants[k], candidate, state));
      if (!grant || !candidate.eligible)
        return { status: 'awaiting-owner', baseline: candidate.baseline, features: candidate.features };
    } else {
      owner();
      grant = v.grant;
      must(
        candidate.eligible &&
          Object.hasOwn(state.grants, grant) &&
          exactGrant(state.grants[grant], candidate, state),
        'Production authorization must cover the entire accepted candidate: ' + featureSet(candidate.features)
      );
    }
    observation(liveRequest(proven.healthy));
    state.grants[grant].bound = candidate.key;
    const before = env.healthy?.source ?? null;
    must(
      remoteTip(project, 'refs/heads/prod') === before,
      'Production ref differs from the observed healthy source'
    );
    git(project, ['merge-base', '--is-ancestor', before ?? state.initial, candidate.source]);
    prod = { before, after: candidate.source };
  } else {
    must(action === 'deploy' && target === candidate.target, 'Unexpected environment for branch');
    if (target === 'test') must(state.activeRelease === candidate.ref, 'Release is no longer active');
  }
  const record = releaseRecord(candidate, target, ++env.fence);
  if (grant) record.grant = grant;
  env.pending = record;
  saveLedger(project, snapshot, state, 'Reserve ' + target + ' ' + candidate.source, prod);
  const request = liveRequest(record);
  let step = 'migration';
  try {
    provider('migrate', request);
    step = 'rollout';
    provider('deploy', request);
    step = 'verification';
    const observed = observation(request);
    const current = loadLedger(project);
    must(current.state.environments[target].pending?.operation === record.operation, 'Deployment superseded');
    markHealthy(current.state, record, observed);
    saveLedger(project, current, current.state, 'Confirm ' + target + ' ' + candidate.source);
    return { ...record, observed };
  } catch (error) {
    const current = loadLedger(project);
    const failed = current.state.environments[target];
    if (failed.pending?.operation === record.operation) {
      failed.lastFailure = { step, operation: record.operation, message: error.message.split('\n')[0] };
      saveLedger(project, current, current.state, 'Hold ' + target + ' after ' + step);
    }
    throw error;
  }
}
try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
