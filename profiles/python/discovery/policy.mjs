import { Snapshot, git } from '../node_modules/architecture-harness/dist/driver/git.js';
import { digest, policyFile, adoptionFile } from '../node_modules/architecture-harness/dist/core/public.js';

export const profile = 'greenfield-python@1';
export const reference = '03dbec6d50585a8bd01f811608983baa84efd5de';
export function resolvePython(base, head, findings, gaps, onboarding) {
  git('merge-base', '--is-ancestor', base.commit, head.commit);
  const protectedFiles = new Set([policyFile, adoptionFile, 'uv.lock', 'pyproject.toml',
    ...[...base.entries.keys(), ...head.entries.keys()].filter(p => p.startsWith('.architecture/'))]);
  for (const path of protectedFiles) {
    if (base.entries.get(path)?.oid !== head.entries.get(path)?.oid)
      findings.push({ rule: 'GOV-01', severity: 'error', id: 'GOV-01:' + path,
        location: path, reason: 'Candidate cannot authorize a changed protected input' });
  }
  // The upstream runner chooses the trusted base. Never search the head for a decision.
  if (!base.entries.has(adoptionFile)) {
    gaps.push('Missing independent review and maintainer adoption at base');
    return null;
  }
  if (onboarding && head.commit === base.commit) {
    gaps.push('Single-revision discovery cannot authorize its own settings');
    return null;
  }
  try {
    const decision = base.json(adoptionFile);
    const origin = new Snapshot(decision.origin);
    git('merge-base', '--is-ancestor', origin.commit, base.commit);
    const policy = origin.json(policyFile);
    const runnerPath = '.architecture/runner.json';
    const pin = new Snapshot(decision.pin);
    git('merge-base','--is-ancestor',pin.commit,base.commit);
    const review = new Snapshot(decision.review);
    git('merge-base','--is-ancestor',pin.commit,review.commit);
    git('merge-base','--is-ancestor',review.commit,base.commit);
    const proof=review.json('architecture/reviews/baseline.json');
    if (pin.commit===review.commit || review.commit===base.commit ||
        git('rev-parse',pin.commit+'^').toString().trim()!==origin.commit ||
        git('rev-parse',origin.commit+'^').toString().trim()!==policy.service ||
        git('diff','--name-only',origin.commit,pin.commit).toString().trim()!==runnerPath ||
        git('diff','--name-only',policy.service,origin.commit).toString().trim().split('\n').some(p=>!p.startsWith('.architecture/')) ||
        proof.service!==policy.service || proof.settings!==origin.commit || proof.pin!==pin.commit ||
        proof.reviewer!==decision.reviewer || proof.verdict!=='conforms' || !proof.reason?.trim() ||
        !decision.reason?.trim() || decision.runnerBinding!==digest(pin.json(runnerPath)) ||
        pin.entries.get(runnerPath).oid!==base.entries.get(runnerPath).oid)
      throw Error('Invalid service, settings, pin or independent review chain');
    if (![decision.id, decision.reviewer, decision.maintainer].every(x => typeof x === 'string' && x.trim())
        || decision.reviewer.trim() === decision.maintainer.trim() || origin.commit === base.commit
        || policy.schemaVersion !== 1 || policy.profile !== profile
        || !Array.isArray(policy.permittedContextEdges)
        || !policy.permittedContextEdges.every(e => Array.isArray(e) && e.length === 2 &&
          e.every(k => typeof k === 'string' && k.trim()))
        || !Array.isArray(policy.budgets) || !policy.budgets.length
        || !policy.budgets.every(b => b && typeof b.scope === 'string' &&
          (b.severity !== 'error' || typeof b.decision === 'string'))
        || !Array.isArray(decision.hard) || decision.hard.some(h => !h?.id || !h.binding)
        || decision.binding !== digest(policy)
        || [...protectedFiles].some(p => p !== adoptionFile && p!==runnerPath &&
          base.entries.get(p)?.oid !== origin.entries.get(p)?.oid))
      throw Error('Invalid base review, profile or binding');
    return { policy, decision };
  } catch (error) {
    gaps.push('Unresolved Python adoption: ' + error.message);
    return null;
  }
}
