// Commit only in an independent disposable clone.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [kit,bundle,work] = process.argv.slice(2);
const cwd=join(work,'per-row');
execFileSync('git',['clone','-q','-b','dev',bundle,cwd]);
const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const base=git('rev-parse','HEAD');
const path=join(cwd,'src/library/modules/lending/application/listing.py');
const source=readFileSync(path,'utf8');
const variant=source.replace('labels = await lookup([item.copy_id for item in page.items])',
  'labels = {}\n        for item in page.items:\n            labels.update(await lookup([item.copy_id]))');
assert.notEqual(source,variant);
writeFileSync(path,variant);
git('add',path);
const head=git('-c','user.name=Fixture','-c','user.email=test@example.org','commit-tree',git('write-tree'),'-p',base,'-m','One title at a time');
const run=spawnSync(process.execPath,[join(kit,'postgres/job.mjs'),'architecture',base,head,'service','reads'],
  {cwd,encoding:'utf8',maxBuffer:128<<20});
writeFileSync(join(work,'growth.json'),run.stdout);
const result=JSON.parse(run.stdout);
assert.equal(run.status,1,run.stderr+JSON.stringify(result.verdict));
const {diagnostics,violations}=result.evidence.backend.payload.checks.reads;
assert(violations.length>0 && violations.every(s=>s==='per-row Catalog lookup'));
assert.equal(diagnostics.one.statements,3);
assert.equal(diagnostics.twenty.statements,22);
console.log('per-row rejected',diagnostics.one,diagnostics.twenty);
