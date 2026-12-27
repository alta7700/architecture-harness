// Run in the disposable control clone, which contains both SHAs.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [work,base,child,kit,local,event,negative]=process.argv.slice(2);
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {reviewAccess}=await import(join(kit,'postgres/proposal.mjs'));
const read=file=>JSON.parse(readFileSync(file));
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{encoding:'utf8'}).trim();
const document=name=>JSON.parse(git('show',base+':.architecture/'+name+'.json'));
const runner=document('runner'),decision=document('adoption'),policy=document('project');
const proof=JSON.parse(git('show',decision.review+':architecture/reviews/baseline.json'));
const commits=[base,decision.review,decision.pin,decision.origin,policy.service];
for(const [index,id] of commits.slice(1).entries()) assert.equal(git('rev-parse',commits[index]+'^'),id);
assert.equal(git('diff','--name-status',decision.review,base),'A\t.architecture/adoption.json');
assert.equal(git('diff','--name-status',decision.pin,decision.review),'A\tarchitecture/reviews/baseline.json');
assert.equal(git('rev-parse',child+'^'),base);
assert.equal(proof.reviewer,decision.reviewer);
assert.equal(decision.maintainer,"owner's delegated representative");
assert.deepEqual(decision.hard,[]);
assert.equal(runner.producer,process.env.PRODUCER);
assert.equal(proof.producer,runner.producer);
assert.equal(decision.authorization.harness,'a61c89957ea6a7d6044a600664e8bf7bf3d9dc7e');
assert.equal(decision.binding,digest(policy));
assert.equal(decision.runnerBinding,digest(runner));
assert.equal(policy.bindingsSha256,digest(document('bindings')));
assert.equal(policy.intentSha256,digest(document('intent')));
const executions=new Set(),clusters=new Set();
const summary={commits,producer:runner.producer,results:{}};
let baseline;
const invoke=(args,code)=>{
  const run=spawnSync(process.execPath,[join(kit,'postgres/ci.mjs'),...args],{encoding:'utf8'});
  assert.equal(run.status,code,run.stderr+run.stdout.slice(0,300));
  return run.stdout;
};
assert.deepEqual(JSON.parse(invoke(['pin'],0)),runner);
for(const [name,dir,head,code] of [['local',local,base,0],['event',event,base,0],['control',negative,child,1]]) {
  const file=job=>join(dir,job+'.json');
  const arch=read(file('architecture')),app=read(file('application')),joined=read(file('join'));
  const binding=arch.context.binding;
  assert.deepEqual(app.context.binding,binding);
  assert.equal(binding.adopted,true);
  assert.equal(binding.baseCommit,base);
  assert.equal(binding.headCommit,head);
  assert.equal(binding.baseTree,git('rev-parse',base+'^{tree}'));
  assert.equal(binding.headTree,git('rev-parse',head+'^{tree}'));
  assert.deepEqual(binding.runner,runner);
  assert.deepEqual(arch.discovery.evidence.adoption,{decision,policy});
  assert.deepEqual(arch.context.authority.inputs,document('intent'));
  assert.equal(arch.context.authority.source,base);
  assert.equal(arch.context.authority.adopted,true);
  assert.deepEqual(arch.context.authority,app.context.authority);
  if(name==='local') baseline=binding;
  if(name==='event') assert.deepEqual(binding,baseline);
  for(const report of [arch,app,joined]) {
    const {sha256,...body}=report;
    assert.equal(digest(body),sha256);
    assert.equal(report.verdict.exit,report.job==='architecture'?0:code);
    assert.deepEqual(report.verdict.incomplete,[]);
    if (report!==joined) {
      assert(!executions.has(report.execution));
      executions.add(report.execution);
      const pg=report.postgres;
      assert.equal(pg.verdict.exit,0);
      assert.deepEqual(pg.required.map(r=>r.check),report===arch?
        ['migrations','effects','commands','reads']:['migrations','effects']);
      const id=pg.evidence.backend.payload.checks.effects.database.cluster;
      assert(id && !clusters.has(id));
      clusters.add(id);
    }
  }
  assert.deepEqual(joined.parts.map(p=>p.sha256),[arch.sha256,app.sha256]);
  const pair=[file('architecture'),file('application')];
  assert.equal(invoke(['join',base,head,...pair],code),readFileSync(file('join'),'utf8'));
  const checks=arch.postgres.evidence.backend.payload.checks;
  const matrix=reviewAccess(checks,document('intent'));
  assert.deepEqual([matrix.sites,matrix.permissions.length],[11,10]);
  assert.deepEqual([checks.commands.links.length,checks.reads.links.length],[234,33]);
  assert.deepEqual(checks.effects.outboxPrivileges,{can_read:false,can_insert:true,can_update:false,witness_read:true});
  assert.equal(app.results.length,7);
  if(!code) {
    assert.deepEqual(app.plan,{changed:[],mode:'full',tests:['tests']});
    assert(app.results.every(r=>r.exit===0));
    assert(app.results.at(-1).stdout.includes('27 passed'));
    writeFileSync(join(work,name+'-pg.json'),JSON.stringify(arch.postgres)+'\n');
  } else {
    assert.equal(app.plan.mode,'affected');
    assert.deepEqual(app.plan.tests,['tests/test_domain.py']);
    assert.deepEqual(joined.verdict.blocking,['Failed domain','Failed tests']);
    assert(app.results.at(-1).stdout.includes('1 failed, 2 passed'));
  }
  summary.results[name]={head,policy:binding.effectivePolicySha256,
    jobs:[arch,app,joined].map(r=>({job:r.job,exit:r.verdict.exit,digest:r.sha256}))};
  console.log(name,head,'architecture',arch.verdict.exit,'application',app.verdict.exit,'join',joined.verdict.exit);
}
const {sha256,...partial}=read(join(event,'architecture.json'));
partial.discovery.adapterResults[0].covered.pop();
const altered=join(work,'partial.json');
writeFileSync(altered,JSON.stringify({...partial,sha256:digest(partial)}));
const missing=JSON.parse(invoke(['join',base,base,altered,join(event,'application.json')],2));
assert(missing.verdict.incomplete.includes('Missing required coverage python-discovery'));
const mismatch=JSON.parse(invoke(['join',base,base,join(event,'architecture.json'),join(negative,'application.json')],2));
assert(mismatch.verdict.incomplete.some(g=>g.includes('Conflicting revision')));
summary.controls={coverage:missing.verdict,mismatch:mismatch.verdict};
console.log('Rehashed coverage omission 2, conflicting SHA 2, independent executions',executions.size,'clusters',clusters.size);
writeFileSync(join(work,'summary.json'),JSON.stringify(summary,null,2)+'\n');
