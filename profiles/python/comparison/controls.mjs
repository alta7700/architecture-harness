// Start from the verified pairs. Never edit an original report or its digest.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [work,head,verdict,base]=process.argv.slice(2);
const kit=join(work,'local/checker');
const prior=join(work,'profiles/python/evidence/return-implementation');
const original=join(work,'original-local'), current=join(work,'local');
const read=file=>JSON.parse(readFileSync(file));
const before=read(join(prior,'comparison.json')), after=read(join(work,'comparison.json'));
assert.deepEqual(after.verdict,{exit:0,blocking:[],incomplete:[]});
assert.deepEqual(after.attempts,before.attempts);
const codes=report=>Object.fromEntries(Object.entries(report.controls).map(([k,v])=>[k,v.exit]));
assert.deepEqual(codes(before),codes(after));
for(const name of ['second return event','swapped returns','exchanged receipts','changed closure',
  'clock future','business clock','participant']) assert.equal(after.controls[name].exit,1);
for(const name of ['missing observation','missing return order','return combined'])
  assert.equal(after.controls[name].exit,2);
assert(after.controls['return combined'].blocking.length>0);
for(const name of ['clock first','clock last']) assert.equal(after.clockBoundaries[name].exit,0);
for(const [index,id] of ['local','receive'].entries()) {
  const result=read(join(work,id+'-record.json'));
  assert.deepEqual(result.differences,[]);
  assert.equal(after.runs[index].raw,result.second.raw);
  assert.equal(before.runs[index].raw,result.first.raw);
  assert.equal(after.runs[index].execution,result.second.plan.execution);
}
function reject(tool,args,env=process.env) {
  const child=spawnSync(process.execPath,[join(kit,'postgres',tool),...args],{env,encoding:'utf8'});
  assert.equal(child.status,2,child.stderr);
  const report=JSON.parse(child.stdout);
  const outcome=report.verdict??report;
  assert.equal(outcome.exit,2);
  assert(outcome.incomplete.length);
  return outcome;
}
const checks={};
for(const [name,revision,left,right] of [
  ['implementationWithVerdict',head,original,current],
  ['verdictWithImplementation',verdict,current,original]
]) {
  checks[name]=reject('ci.mjs',['join',base,revision,join(left,'architecture.json'),join(right,'application.json')]);
  assert.deepEqual(checks[name].incomplete,['Conflicting revision, policy or shared execution']);
}
const partial=join(work,'partial');
mkdirSync(partial);
for(const name of ['pin.json','application.json','join.json','architecture.exit','application.exit','join.exit'])
  copyFileSync(join(original,name),join(partial,name));
checks.missingArchitecture=reject('records.mjs',[verdict,partial,current]);
checks.substitutedPair=reject('records.mjs',[verdict,current,current]);
const {AH_RETURN_RECORD,...withoutRecord}=process.env;
assert(AH_RETURN_RECORD);
checks.missingRecordSelection=reject('records.mjs',[verdict,original,current],withoutRecord);
console.log(JSON.stringify({checks,withinRevision:codes(after)},null,2));
