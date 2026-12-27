// Compare only after two successful, independent, externally authorized joins.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha } from '../python/integrity.mjs';
import { transition as t } from '../discovery/intent.mjs';
import { records } from '../discovery/authority.mjs';
import { python,root,pin } from './basis.mjs';
const worker=join(root,'postgres');
function verify(directory,revision) {
  const file=name=>join(directory,name+'.json');
  const read=name=>JSON.parse(readFileSync(file(name)));
  const joined=JSON.parse(execFileSync(process.execPath,[join(worker,'ci.mjs'),'join',
    t.base,revision,file('architecture'),file('application')],{stdio:'pipe'}));
  assert.deepEqual(joined,read('join'));
  assert.deepEqual(joined.verdict,{exit:0,blocking:[],incomplete:[]});
  for (const job of ['architecture','application','join'])
    assert.equal(readFileSync(join(directory,job+'.exit'),'utf8').trim(),'0');
  assert.deepEqual(read('pin'),pin());
  const a=read('architecture'),b=read('application');
  assert(a.context.authority.grant && b.context.authority.grant);
  const pg=a.postgres.evidence.backend, p=pg.plan;
  const facts=JSON.parse(execFileSync(python,['-IB',join(worker,'recheck.py'),'facts'],
    {input:JSON.stringify(a.postgres),maxBuffer:8<<20}));
  assert.equal(facts.exit,0);
  return {input:p.input,plan:p,grant:a.context.authority.grant,attempts:facts.attempts,
    runs:[a.execution,b.execution,p.execution,b.postgres.evidence.backend.plan.execution,
      a.discovery.evidence.backend.plan.execution],cluster:pg.payload.checks.effects.database.cluster,
    raw:pg.rawSha256,files:Object.fromEntries(['architecture','application','join'].map(k=>[k,sha(readFileSync(file(k)))]))};
}
try {
  const [verdict,left,right]=process.argv.slice(2);
  const record=records(process.env.AH_RETURN_LIBRARY,t.implementation,verdict);
  const first=verify(left,t.implementation),second=verify(right,verdict);
  const {comparison,record:selection,...grant}=second.grant;
  assert.equal(selection,process.env.AH_RETURN_RECORD);
  assert.deepEqual(comparison,record);
  assert.deepEqual(grant,first.grant);
  for (const k of ['tools','sources','change','scope','probe','mandatory']) assert.deepEqual(first.plan[k],second.plan[k]);
  for (const k of ['inputs','source','transition','adopted','proposed']) assert.deepEqual(first.plan.authority[k],second.plan.authority[k]);
  for (const k of ['history','target','job']) assert.deepEqual(first.plan.manifest[k],second.plan.manifest[k]);
  assert.equal(new Set([...first.runs,...second.runs]).size,10);
  assert.notEqual(first.cluster,second.cluster);
  const differences=[...new Set([...Object.keys(first.attempts),...Object.keys(second.attempts)])].filter(key=>{
    try {assert.deepEqual(first.attempts[key],second.attempts[key]);return false;}
    catch {return true;}
  });
  console.log(JSON.stringify({record,first,second,differences}));
  process.exitCode=differences.length?1:0;
} catch {
  console.log(JSON.stringify({exit:2,incomplete:['Missing authority, evidence or record equivalence']}));
  process.exitCode=2;
}
