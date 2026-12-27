// Run from the independent project. The trusted scheduler supplies both revisions.
import { spawnSync } from 'node:child_process';
import { resolvePython } from '../discovery/policy.mjs';
import { precision } from '../discovery/precision.mjs';
import { bindings, reviewAccess } from './proposal.mjs';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Snapshot } from '../node_modules/architecture-harness/dist/driver/git.js';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';
import { application, selection, tasks } from './application.mjs';
import { root,python,basis,pin } from './basis.mjs';

const [job,origin,revision,...files]=process.argv.slice(2);
const equal=(a,b)=>digest([a])===digest([b]);
const need=(ok,reason)=>{if(!ok) throw Error(reason);};
const envelope=body=>({...body,sha256:digest(body)});
function capture(command,args) {
  const run=spawnSync(command,args,{encoding:'utf8',env:{...process.env,NODE_BINARY:process.execPath},maxBuffer:128<<20});
  const report=JSON.parse(run.stdout);
  need(run.status===report.verdict.exit,'Missing result for '+args[0]);
  return report;
}
function decision(blocking,incomplete) {
  return {exit:incomplete.length?2:blocking.length?1:0,blocking:[...new Set(blocking)],incomplete:[...new Set(incomplete)]};
}

function inspect(body,base,head) {
  const {job,context,postgres,discovery,results,plan}=body;
  need(body.version===1 && body.execution,'Missing job identity');
  const architecture=job==='architecture';
  need(architecture || job==='application','Unknown job');
  need(equal(context,basis(job,base,head)),'Conflicting revision, policy, producer or plan');
  const {blocking,incomplete,binding}=structuredClone(context);
  const consume=(report,expected)=>{
    const {input,verdict}=report;
    for (const key of ['baseCommit','baseTree','headCommit','headTree','profile'])
      need(input?.[key]===binding[key],'Wrong '+key);
    need(equal(report.required.map(r=>r.check),expected) &&
      equal(report.adapterResults.map(r=>r.check),expected),'Missing required check');
    for(const [index,name] of expected.entries()) {
      const want=(name==='public-contracts'?['normal','preview']:
        ['python-discovery','module-budgets'].includes(name)?
        [...head.entries.keys()].filter(p=>p.startsWith('src/')):[name]).sort();
      const row=report.adapterResults[index];
      need(equal([...report.required[index].expected].sort(),want) &&
        equal([...row.covered].sort(),want) && row.observedInputSha256===digest(input),
        'Missing required coverage '+name);
      blocking.push(...row.findings.filter(f=>f.severity==='error').map(f=>f.reason));
      incomplete.push(...row.unresolved);
    }
    blocking.push(...verdict.blocking);
    incomplete.push(...verdict.incomplete.filter(x=>x!=='Discovery only: full Python readiness is not qualified'));
  };
  consume(postgres,architecture?['migrations','effects','commands','reads']:['migrations','effects']);
  const pg=postgres.evidence.backend;
  need(postgres.input.effectivePolicySha256===digest({history:context.migrations.history,additions:[],
    scope:'service',probe:'full',producer:binding.runner.producer,authority:context.authority}), 'Wrong PostgreSQL policy');
  need(pg.version===1 && pg.payload.version===1 && equal(pg.plan,pg.payload.binding) &&
    equal(pg.plan.input,postgres.input) && equal(pg.plan.manifest,context.migrations) &&
    equal(pg.plan.authority,context.authority) && pg.plan.tools.producer===binding.runner.producer &&
    pg.plan.probe==='full' && pg.plan.scope==='service' && digest(pg.payload)===pg.rawSha256,'Invalid PostgreSQL proof');
  need(equal(pg.plan.mandatory,postgres.required.map(r=>r.check)), 'Missing mandatory PostgreSQL scope');
  for(const check of pg.plan.mandatory) {
    const proof=pg.payload.checks[check];
    need(proof?.links.length,'Missing PostgreSQL evidence '+check);
    incomplete.push(...proof.gaps);
    blocking.push(...proof.violations);
  }
  if(architecture) {
    consume(discovery,['python-discovery','module-budgets','public-contracts']);
    const d=discovery.evidence.backend;
    need(equal(d.plan.variants,['normal','preview']) && d.plan.service===true, 'Wrong discovery scope');
    const adopted=resolvePython(base,head,[],[],false);
    need(discovery.input.effectivePolicySha256===digest(adopted) && equal(discovery.evidence.adoption,adopted),
      'Wrong discovery policy');
    need(equal(d.plan.input,discovery.input) && equal(d.plan.intent,context.authority) &&
      d.plan.tools.manifest.producer===binding.runner.producer && equal(d.migrations,context.migrations),
      'Wrong discovery inputs');
    const verify=spawnSync(python,['-IB',join(root,'postgres/recheck.py')],{
      input:JSON.stringify(postgres),encoding:'utf8',maxBuffer:8<<20});
    need(verify.status===0,'Unavailable command replay');
    const replay=JSON.parse(verify.stdout);
    blocking.push(...replay.blocking);
    incomplete.push(...replay.incomplete);
    if(context.authority.grant && digest(bindings(pg,d))!==context.authority.grant.bindings)
      incomplete.push('Unreviewed successor binding change');
    if(context.authority.transition) {
      try { reviewAccess(pg.payload.checks,context.authority.inputs); }
      catch { incomplete.push('Unreconciled access inventory'); }
      for(const name of d.plan.variants)
        try { precision(d.head.observations[name].precision,context.authority.inputs); }
        catch { incomplete.push('Unreconciled exact ID observations '+name); }
    }
    if(binding.adopted && !context.authority.transition) {
      const baseline=base.json('.architecture/bindings.json');
      if(digest(baseline)!==base.json('.architecture/project.json').bindingsSha256 ||
        !equal(bindings(pg,d),baseline)) incomplete.push('Unreviewed project binding change');
    }
    need(d.head.rawSha256===digest([d.head.inventory,d.head.observations]),'Changed discovery observation');
    for(const variant of ['normal','preview']) {
      const observed=d.head.observations[variant];
      const contract=d.contracts[variant];
      need(observed?.caller && observed.list?.caller && observed.wire && observed.list?.wire &&
        contract.client?.exit===0 && !contract.client.stale.length, 'Missing wire or consumer coverage '+variant);
      const routes=d.contracts[variant].routes;
      for(const {operation,owner} of Object.values(context.authority.inputs)) {
        if(!routes.some(r=>r.operation===operation && r.owner===owner && r.exercised===2) ||
          new Set(d.links.filter(l=>l.obligation===variant+'/'+operation && l.run===d.plan.execution).map(l=>l.kind)).size!==4)
          incomplete.push('Missing registration or execution '+variant+' '+operation);
      }
    }
    for(const id of discovery.verdict.warnings) incomplete.push('Pending independent disposition '+id);
  } else {
    need(equal(plan,selection(base,head)),'Wrong affected selection');
    const mandatory=tasks(plan);
    need(equal(results.map(r=>r.name),Object.keys(mandatory)),'Missing application task');
    for (const row of results) {
      need(equal(row.command,mandatory[row.name]),'Wrong task command '+row.name);
      if(row.exit===null || row.signal || row.exit!==0 && row.name==='locked-install') incomplete.push('Unavailable '+row.name);
      else if(row.exit!==0) blocking.push('Failed '+row.name);
      if(['tests','runtime'].includes(row.name) && !/\d+ passed/.test(row.stdout)) incomplete.push('No passing tests recorded '+row.name);
    }
  }
  return decision(blocking,incomplete);
}

function main(){
  if(job==='pin') return pin();
  const base=new Snapshot(origin),head=new Snapshot(revision);
  if(job==='join'){
    need(files.length===2,'Expected both job reports');
    const issues=[],blockers=[];
    const parts=files.map((file,index)=>{
      const {sha256,verdict,...body}=JSON.parse(readFileSync(file));
      need(body.job===['architecture','application'][index] && digest({...body,verdict})===sha256,'Invalid job or digest');
      let checked;
      try { checked=inspect(body,base,head); }
      catch (error) { checked=decision(verdict.blocking,[error.message]); }
      if(!equal(verdict,checked)) issues.push(...checked.incomplete,'Wrong job verdict');
      blockers.push(...checked.blocking);
      return {job:body.job,execution:body.execution,sha256,binding:body.context.binding,verdict};
    });
    need(equal(parts[0].binding,parts[1].binding) && parts[0].execution!==parts[1].execution,'Conflicting revision, policy or shared execution');
    return envelope({job,parts,verdict:decision([...parts.flatMap(p=>p.verdict.blocking),...blockers],[...parts.flatMap(p=>p.verdict.incomplete),...issues])});
  }
  const context=basis(job,base,head);
  const body={version:1,job,execution:randomUUID(),context};
  body.postgres=capture(process.execPath,[join(root,'postgres/job.mjs'),job,origin,revision,'service','full']);
  if(job==='architecture') {
    body.discovery=capture(python,['-IB',join(root,'postgres/discover.py'),'check','--base',origin,'--head',revision,
      '--format','json','--profile',context.binding.profile]);
  } else {
    body.plan=selection(base,head);
    body.results=application(base,head,body.plan);
  }
  try { body.verdict=inspect(body,base,head); }
  catch(error){ body.verdict=decision([...context.blocking,...body.postgres.verdict.blocking,...(body.discovery?.verdict.blocking??[])],
    [...context.incomplete,error.message]); }
  return envelope(body);
}
try {
  const report=main();
  console.log(JSON.stringify(report));
  process.exitCode=report.verdict?.exit??0;
} catch(error) {
  console.log(JSON.stringify({job,verdict:decision([], [error.message])}));
  process.exitCode=2;
}
