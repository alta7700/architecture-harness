import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { Snapshot } from '../node_modules/architecture-harness/dist/driver/git.js';
import { digest, finish } from '../node_modules/architecture-harness/dist/core/public.js';
import { verifyInstallation } from '../node_modules/architecture-harness/dist/driver/installation.js';
import { verify, sha } from '../python/integrity.mjs';
import { intent } from '../discovery/intent.mjs';
import { resolvePython } from '../discovery/policy.mjs';
import { entry, guard, initial } from '../discovery/migrations.mjs';

const here = import.meta.dirname, kit = join(here,'../python');
const second = '202612260002_titles.sql';
const [job, origin, revision, scope = 'baseline', probe='full'] = process.argv.slice(2);

function pinned() {
  const pins = verify(kit);
  const driver = verifyInstallation(readFileSync(join(here,'../runner.json')));
  const manifests = {};
  for (const kind of ['discovery','postgres']) {
    const manifest = JSON.parse(readFileSync(join(here,'../'+kind+'.json')));
    for (const [file,hash] of Object.entries(manifest.files)) {
      const path = join(here,'..',kind,file);
      if (!lstatSync(path).isFile() || sha(readFileSync(path)) !== hash) throw Error('Changed worker '+file);
    }
    manifests[kind] = manifest;
  }
  if (manifests.discovery.producer !== manifests.postgres.producer) throw Error('Producer mismatch');
  for (const [tool,hash] of Object.entries(pins.tools)) {
    const path = execFileSync('/usr/bin/which',[tool],{encoding:'utf8'}).trim();
    if (sha(readFileSync(path)) !== hash) throw Error('Native pin mismatch '+tool);
  }
  return { ...pins, driver:driver.installedSha256, node:process.version,
    producer:manifests.postgres.producer, postgres:manifests.postgres.files,
    discovery:digest(manifests.discovery), fixture:manifests.discovery.fixture };
}

const findings = [], problems = [], required = [], results = [], backend = {version:1};
const change = 'add-python-library-profile';
let input = null;
try {
  const tools = pinned(), base = new Snapshot(origin), head = new Snapshot(revision);
  if (!['baseline','transition','service'].includes(scope)) throw Error('Unsupported synthetic plan');
  if (!['full','effects-only','single','reads'].includes(probe)) throw Error('Unsupported probe');
  const mandatory=['migrations','effects'];
  if(job==='architecture' && ['full','single'].includes(probe)) mandatory.push('commands');
  if(job==='architecture' && scope==='service' && ['full','reads'].includes(probe)) mandatory.push('reads');
  const history = [entry(initial,tools.fixture[initial])];
  const additions = scope === 'transition' ? [entry('db/migrations/'+second,tools.postgres[second])] : [];
  if (scope === 'service') history.push(entry('db/migrations/'+second,tools.postgres[second]));
  const authorityGaps=[], authorityFindings=[];
  const accepted=scope==='service' ? resolvePython(base,head,authorityFindings,authorityGaps,false) : null;
  const authority=intent(base,head,accepted,scope==='service',authorityFindings,authorityGaps);
  if(scope==='service') {
    findings.push(...authorityFindings);
    problems.push(...authorityGaps.filter(g=>!g.startsWith('Missing independent review')));
  }
  input = {baseCommit:origin,baseTree:base.tree,headCommit:revision,headTree:head.tree,
    profile:'greenfield-python@1', effectivePolicySha256:digest({history,additions,scope,probe,producer:tools.producer,authority})};
  guard(job,base,head,history,additions,manifest => {
    const plan = backend.plan = {input, change, manifest, tools, authority, execution:randomUUID(), scope, probe, mandatory, sources:{}};
    const scratch = mkdtempSync('/private/tmp/pg-proof-');
    try {
      for (const [file,hash] of Object.entries(tools.fixture)) {
        for (const tree of [base,head]) if (sha(tree.read(file)) !== hash) throw Error('Changed fixture '+file);
      }
      for (const path of head.entries.keys()) {
        if (!path.startsWith('src/') && !path.startsWith('db/')) continue;
        if (!/^(src|db)\/(\w+\/)*\w+\.(py|sql)$/.test(path)) throw Error('Unsupported source '+path);
        const to = join(scratch,path), bytes = head.read(path);
        mkdirSync(dirname(to),{recursive:true});
        writeFileSync(to,bytes,{flag:'wx'});
        plan.sources[path] = {blob:head.entries.get(path).oid,sha256:sha(bytes)};
      }
      const payload = JSON.parse(execFileSync(join(kit,'.venv/bin/python'), ['-IB',join(here,'run.py')], {
        cwd:scratch, input:JSON.stringify(plan), maxBuffer:128<<20,
        env:{LC_ALL:"C",PATH:process.env.PATH,NODE_BINARY:process.execPath,DOCKER_CONTEXT:process.env.DOCKER_CONTEXT,
          DOCKER_ENDPOINT:process.env.DOCKER_ENDPOINT}
      }));
      backend.payload = payload;
      backend.rawSha256 = digest(payload);
      if (payload.version !== 1 || digest(payload.binding) !== digest(plan)) throw Error('Wrong job binding');
      for (const check of mandatory) {
        const rule = check==='effects' ? 'OWN-01' : 'UOW-01';
        required.push({rule,check,scope,expected:[check]});
        const proof = payload.checks[check];
        results.push({ schemaVersion:1, check, scope, observedInputSha256:digest(input),
          adapter:input.profile, tool:'Dbmate 2.32.0 + asyncpg 0.32.0 + PostgreSQL 18.3',
          command:process.argv.slice(2),rawExit:0,reporter:'json',evidenceRef:'#/evidence/backend',
          covered:proof.links.length ? [check] : [], unresolved:proof.gaps,
          findings:proof.violations.map(reason=>({rule,id:check+':'+digest(reason),severity:'error',location:scope,reason})) });
      }
    } finally { rmSync(scratch,{recursive:true,force:true}); }
  });
} catch (error) {
  if (/migration/i.test(error.message) && !backend.plan)
    findings.push({rule:'GOV-01',id:'GOV-01:migrations',severity:'error',location:'db/migrations',reason:error.message});
  problems.push('PostgreSQL job incomplete: '+error.message);
}
const report = finish(change,input,required,results,{backend},findings,problems);
console.log(JSON.stringify(report));
process.exitCode = report.verdict.exit;
