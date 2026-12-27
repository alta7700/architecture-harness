import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, commit, root, write } from './project.mjs';

const name = '202612260002_titles.sql';
write('db/migrations/'+name,readFileSync(join(checker,'postgres',name)));
const head = commit();
for (const job of ['application','architecture']) {
  const task = spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),job,base,head,'transition'],
    {cwd:root,encoding:'utf8',maxBuffer:128<<20});
  writeFileSync(join(process.argv[3],job+'.json'),task.stdout);
  const r = JSON.parse(task.stdout);
  assert.equal(task.status,0,task.stderr+JSON.stringify(r.verdict));
  const { raw,links } = r.evidence.backend.payload.checks.migrations;
  assert.deepEqual(links.map(l=>l.version),['202612260001','202612260002']);
  assert.equal(raw.upgrade.pending.links[0].result,'COMMIT');
  assert.deepEqual(raw.failed.after,raw.failed.previous);
  assert.equal(raw.failed.pending.links[0].result,'ROLLBACK');
  assert.equal(raw['sorted only'].exit,2);
  assert.equal(raw['old schema'].exit,2);
  console.log(job,head,'fresh, upgrade, repeat, failed rollback 0, sorted only and stale schema 2');
}
