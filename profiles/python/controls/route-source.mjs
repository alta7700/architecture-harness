// Move a module and change a literal route without teaching the checker either name.
import assert from 'node:assert/strict';
import { execFileSync,spawnSync } from 'node:child_process';
import { readFileSync,writeFileSync,renameSync } from 'node:fs';
import { join } from 'node:path';
const [kit,bundle,out]=process.argv.slice(2);
const cwd=join(out,'route-source');
execFileSync('git',['clone','-q','-b','dev',bundle,cwd]);
process.chdir(cwd);
const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.org',...args],{encoding:'utf8'}).trim();
const base=git('rev-parse','HEAD');
const root='src/library/modules/lending/';
const change=(name,from,to)=>writeFileSync(root+name,readFileSync(root+name,'utf8').replace(from,to));
renameSync(root+'application/issue.py',root+'application/borrowing.py');
for(const file of ['public.py','presentation/http.py','infrastructure/postgres.py'])
  change(file,'application.issue','application.borrowing');
change('presentation/http.py','@router.get("/loans")','@router.get("/synthetic")');
git('add','src');
const head=git('commit-tree',git('write-tree'),'-p',base,'-m','Unapproved synthetic route and moved application source');
const run=spawnSync(process.execPath,[join(kit,'postgres/job.mjs'),'architecture',base,head,'service','effects-only'],
  {encoding:'utf8',maxBuffer:16<<20});
const report=JSON.parse(run.stdout);
assert.equal(run.status,1,JSON.stringify(report.verdict));
const effects=report.evidence.backend.payload.checks.effects;
assert.equal(effects.links.filter(x=>x.operation==='POST /loans').length,8);
assert.equal(effects.links.filter(x=>x.operation==='GET /synthetic').length,3);
assert(effects.registrations.some(r=>r.participants.some(p=>p.path.endsWith('application/borrowing.py'))));
assert(effects.violations.some(v=>v.includes('GET /synthetic')));
console.log('moved source, 8 original and 3 newly attributed sites, unapproved access 1');
