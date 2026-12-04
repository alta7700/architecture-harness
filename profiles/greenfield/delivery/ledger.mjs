// The same remote Git compare-and-swap is used by local controllers and GitHub jobs.
// Each commit is an auditable state transition. A rejected push performs no external operation.
import { git, sha, requireThat } from './policy.mjs';

const ledgerRef = 'refs/heads/harness-delivery-state';
export function remoteTip(project, ref) {
  const line = git(project, ['ls-remote', '--refs', 'origin', ref]);
  if (!line) return null;
  const [oid, name] = line.split(/\s+/);
  requireThat(name === ref, 'Ambiguous remote ref ' + ref);
  return sha(oid);
}
export function loadLedger(project) {
  const before = remoteTip(project, ledgerRef);
  if (!before) return { before: null, state: null };
  git(project, ['fetch', '--quiet', '--no-tags', 'origin', ledgerRef]);
  requireThat(git(project, ['rev-parse', 'FETCH_HEAD']) === before, 'Ledger advanced. Retry the request.');
  return { before, state: JSON.parse(git(project, ['show', before + ':state.json'])) };
}
export function saveLedger(project, snapshot, state, message, prod) {
  const blob = git(project, ['hash-object', '-w', '--stdin'], JSON.stringify(state) + '\n');
  const tree = git(project, ['mktree'], '100644 blob ' + blob + '\tstate.json\n');
  const parents = snapshot.before ? ['-p', snapshot.before] : [];
  const commit = git(project, [
    '-c',
    'user.name=Harness delivery',
    '-c',
    'user.email=delivery@example.invalid',
    'commit-tree',
    tree,
    ...parents,
    '-m',
    message
  ]);
  const leases = ['--force-with-lease=' + ledgerRef + ':' + (snapshot.before ?? '')];
  const refs = [commit + ':' + ledgerRef];
  if (prod) {
    leases.push('--force-with-lease=refs/heads/prod:' + (prod.before ?? ''));
    refs.push(sha(prod.after) + ':refs/heads/prod');
  }
  git(project, ['push', '--quiet', '--atomic', ...leases, 'origin', ...refs]);
  return commit;
}
