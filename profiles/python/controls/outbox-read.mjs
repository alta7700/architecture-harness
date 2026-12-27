// Same owner and approved write, with exactly one additional read in that operation.
import assert from 'node:assert/strict';
import { execFileSync,spawnSync } from 'node:child_process';
import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [kit,bundle,work]=process.argv.slice(2);
const cwd=join(work,'outbox-read');
execFileSync('git',['clone','-q','-b','dev',bundle,cwd]);
process.chdir(cwd);
const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.org',...args],{encoding:'utf8'}).trim();
const base=git('rev-parse','HEAD');
const path='src/library/modules/lending/infrastructure/postgres.py';
const original=readFileSync(path,'utf8');
const extra='        await self.sql.row("SELECT loan_id FROM lending.outbox WHERE reader=$1", request.reader)';
const variant=original.replace('        if result != "INSERT 0 1":',extra+'\n$&');
assert.notEqual(variant,original);
writeFileSync(path,variant);
git('add',path);
const head=git('commit-tree',git('write-tree'),'-p',base,'-m','Single read in event writer');
const run=spawnSync(process.execPath,[join(kit,'postgres/job.mjs'),'architecture',base,head,'service','effects-only'],
  {encoding:'utf8',maxBuffer:16<<20});
writeFileSync(join(work,'outbox-read.json'),run.stdout);
const report=JSON.parse(run.stdout);
assert.equal(run.status,1,JSON.stringify(report.verdict));
const effects=report.evidence.backend.payload.checks.effects;
assert.equal(effects.links.length,12);
const events=effects.links.filter(l=>l.effects.some(e=>e.target==='lending.outbox'));
assert.deepEqual(events.map(l=>[l.operation,l.actor,l.site.function,l.effects[0].owner,l.effects[0].action]),[
  ['POST /loans','lending','Repository.record_event','lending','INSERT'],
  ['POST /loans','lending','Repository.record_event','lending','READ']
]);
assert.deepEqual(effects.gaps,[]);
assert.deepEqual(effects.violations,['unpermitted access POST /loans lending READ lending.outbox']);
console.log('extra same-owner read rejected',run.status,effects.violations);
