import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, commit, root, read, write, run } from './project.mjs';
const { Snapshot } = await import(join(checker,'node_modules/architecture-harness/dist/driver/git.js'));
const { guard, entry, initial } = await import(join(checker,'discovery/migrations.mjs'));
const { sha } = await import(join(checker,'python/integrity.mjs'));
const hash = JSON.parse(readFileSync(join(checker,'discovery.json'))).fixture[initial];
const original = read(initial);
const later = initial.replace('001_', '002_');
const prior = initial.replace('001_', '000_');
const history = [entry(initial,hash)];
const next = entry(later,sha('second'));
process.chdir(root);
const before = new Snapshot(base);
for (const job of ['application','architecture']) {
  let started = 0;
  const probe = (after, additions = [], old = before) => {
    if (!additions.length && after!==base) {
      const child = spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),job,old.commit,after],
        {cwd:root,encoding:'utf8'});
      assert.equal(child.status,2,child.stderr);
      const stopped=JSON.parse(child.stdout);
      assert(!stopped.evidence.backend.plan && !stopped.evidence.backend.payload);
      assert(stopped.verdict.blocking.includes('GOV-01:migrations'));
    }
    return guard(job,old,new Snapshot(after),history,additions, () => ++started);
  };
  assert.equal(probe(base),1);
  write(later,'second');
  const two = commit();
  assert.equal(probe(two,[next]),2);
  assert.throws(() => probe(two), /inventory/);
  assert.throws(() => probe(two,[next,history[0]]), /ordered/);
  unlinkSync(later);
  for (const extra of [prior,initial.replace('lending','alias'),later + '.txt']) {
    write(extra,original);
    const head = commit();
    assert.throws(() => probe(head), /inventory|Invalid migration/);
    unlinkSync(extra);
  }
  write(initial,original+'\n');
  const edited = commit();
  assert.throws(() => probe(edited), /inventory/);
  assert.throws(() => probe(edited,[],new Snapshot(edited)), /inventory/);
  const report = run(edited);
  assert(!report.evidence.backend.base && !report.evidence.backend.head);
  assert(report.verdict.blocking.length && report.verdict.incomplete.some(g => g.includes('before composition')));
  unlinkSync(initial);
  assert.throws(() => probe(commit()), /inventory/);
  write(initial.replace('lending','renamed'),original);
  assert.throws(() => probe(commit()), /inventory/);
  unlinkSync(initial.replace('lending','renamed'));
  symlinkSync('../seed.sql',initial);
  assert.throws(() => probe(commit()), /Nonregular/);
  unlinkSync(initial);
  write(initial,original);
  assert.equal(started,2);
  console.log(job, '2 permitted, 10 rejected before sentinel, discovery stopped before composition');
}
