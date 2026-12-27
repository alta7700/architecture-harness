// Change copies after the two stable runs. Never update a kit or candidate.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync,spawnSync } from 'node:child_process';
import { join } from 'node:path';

const [work,kit]=process.argv.slice(2);
const read=(...paths)=>JSON.parse(readFileSync(join(work,...paths)));
const {contracts}=await import(join(kit,'discovery/contracts.mjs'));
const {precision}=await import(join(kit,'discovery/precision.mjs'));
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {base,head}=read('summary.json').inputs;
const d=read('one','architecture.json').discovery.evidence.backend;
const operation=d.plan.intent.inputs.return.operation;
const outcomes={};
for(const name of ['hidden','removed','legacy']) {
  const after=structuredClone(d.head);
  for(const variant of d.plan.variants) {
    const raw=after.observations[variant],inventory=after.inventory[variant];
    if(name==='hidden') {
      for(const item of [inventory,...raw.traces]) item.registrations.find(r=>r.operation===operation).published=false;
      for(const doc of [raw.export.body,inventory.schema]) delete doc.paths[operation.split(' ')[1]];
    } else {
      for(const doc of [raw.export.body,inventory.schema]) {
        const model=doc.components.schemas[name==='removed'?'ReturnReceipt':'Receipt'];
        model.required=model.required.filter(k=>k!=='copy_id');
      }
    }
  }
  const result=contracts(d.plan,d.base,after);
  const blocking=result.findings.map(f=>f.reason);
  if(name==='hidden') assert(blocking.some(s=>s.includes('hidden '+operation)));
  if(name==='legacy') assert(blocking.some(s=>s.includes('Lost response guarantee copy_id')));
  assert(result.gaps.filter(s=>s.includes('unsupported OpenAPI shape')).length===2);
  outcomes[name]={blocking,incomplete:result.gaps};
}
const stale=JSON.parse(execFileSync(process.execPath,[join(kit,'discovery/client.mjs'),'check','returns'],{
  input:JSON.stringify(d.base.inventory.normal.schema)}));
assert(stale.stale.length && stale.exit!==0);
outcomes.stale={changed:stale.stale,compiler:stale.exit};
const trials=d.head.observations.normal.precision;
for(const [caseName,source,exact] of [['unsafe HTTP','issue','9007199254740993'],['wrong neighbor','string','9007199254740993']]) {
  const copy=structuredClone(trials);
  const row=copy.find(t=>t.exact===exact&&t.source===source);
  if(source==='issue') row.requests.push(operation.replace('{loanId}',String(Number(exact))).split(' '));
  else {
    const find=id=>row.after.loans.find(l=>l.loan_id===id);
    const a=find(exact),b=find(String(Number(exact)));
    [a.returned_at,b.returned_at]=[b.returned_at,a.returned_at];
  }
  assert.throws(()=>precision(copy,d.plan.intent.inputs),assert.AssertionError);
  outcomes[caseName]='rejected';
}
// A different revision's job cannot be substituted into this join.
const code=spawnSync(process.execPath,[join(kit,'postgres/ci.mjs'),'join',base,head,
  join(work,'one/architecture.json'),join(work,'parent/application.json')]);
const cross=JSON.parse(code.stdout).verdict;
assert(code.status===2 && cross.incomplete.some(s=>s.includes('Conflicting revision')));
outcomes.cross=cross;
const proof=read('permission.json');
assert.equal(proof.exit,2);
assert.deepEqual(proof.blocking,['unpermitted access '+operation+' lending READ lending.permissions']);
assert.equal(proof.status,200);
assert.equal(proof.session.pid,proof.dispatch.pid);
assert(proof.session.message.endsWith(': '+proof.dispatch.sql));
assert.equal(proof.dispatch.result.eligible,true);
const link=proof.effects.links.find(l=>l.operation===operation && l.site.line===proof.dispatch.site.line && l.sql===proof.dispatch.sql);
assert(link && link.effects.some(e=>e.target==='lending.permissions' && e.action==='READ'));
assert(!Object.hasOwn(d.plan.intent.inputs.return.access,'lending.permissions'));
outcomes.permission={exit:proof.exit,blocking:proof.blocking,incomplete:proof.incomplete,raw:digest(proof)};
console.log(JSON.stringify(outcomes,null,2));
