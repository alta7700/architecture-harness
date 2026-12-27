// Only the trusted runner supplies history and additions. Never read a plan from HEAD.
import { isDeepStrictEqual } from 'node:util';
import { sha } from '../python/integrity.mjs';
import { git } from '../node_modules/architecture-harness/dist/driver/git.js';

export const initial = 'db/migrations/202612260001_lending.sql';
export function entry(path, sha256) {
  const match = /^db\/migrations\/([1-9][0-9]{11})_[a-z][a-z0-9_]*\.sql$/.exec(path);
  if (!match || !/^[a-f0-9]{64}$/.test(sha256)) throw Error('Invalid migration path or digest ' + path);
  return { version: match[1], path, sha256 };
}

function inventory(snapshot) {
  return [...snapshot.entries].filter(([path]) => path === 'db' || /^db\/migrations(?:\/|$)/.test(path))
    .map(([path, file]) => {
      if (file.mode !== '100644') throw Error('Nonregular or executable migration ' + path);
      return entry(path, sha(snapshot.read(path)));
    });
}

export function guard(job, base, head, history, additions, proceed) {
  if (!['architecture','application'].includes(job)) throw Error('Unknown verification job');
  git('merge-base', '--is-ancestor', base.commit, head.commit);
  const target = history.concat(additions);
  if (!history.length) throw Error('Missing protected migration history');
  for (const [i, item] of target.entries()) {
    if (!isDeepStrictEqual(item, entry(item.path, item.sha256)) ||
        (i && target[i-1].version >= item.version)) throw Error('Invalid ordered manifest ' + item.path);
  }
  for (const [snapshot, expected] of [[base,history],[head,target]]) {
    const actual = inventory(snapshot);
    if (!isDeepStrictEqual(actual, expected))
      throw Error('Migration inventory mismatch ' + JSON.stringify({ revision:snapshot.commit, actual, expected }));
  }
  return proceed({ job, base:base.tree, head:head.tree, history, target });
}
