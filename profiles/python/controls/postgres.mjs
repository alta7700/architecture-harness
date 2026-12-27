// Cross-check installed reports before publishing synthetic evidence.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { git, sha } from '../manifest.mjs';

const checker=resolve(process.argv[2]), work=resolve(process.argv[3]);
const { digest, finish }=await import(join(checker,'node_modules/architecture-harness/dist/core/public.js'));
const read=name=>JSON.parse(readFileSync(join(work,name+'.json')));
const adapter='profiles/python/postgres/';
function verify(report,name) {
  const {change,input,required,adapterResults,evidence,policyFindings,verdict}=report;
  const {plan,payload,rawSha256}=evidence.backend;
  assert.deepEqual(plan.input,input);
  assert.deepEqual(plan,payload.binding);
  assert.equal(rawSha256,digest(payload));
  assert.equal(verdict.exit,0);
  assert.deepEqual(finish(change,input,required,adapterResults,evidence,policyFindings,[]).verdict,verdict);
  for (const [file,hash] of Object.entries(plan.tools.postgres)) {
    const path=file==='reference.txt'
      ? 'c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf:examples/python-library/src/library/modules/lending/infrastructure/postgres.py'
      : plan.tools.producer+':'+adapter+file;
    assert.equal(sha(git('show',path)),hash);
  }
  const {migrations,effects,commands}=payload.checks;
  assert.equal(migrations.schema,effects.schema);
  assert.deepEqual(migrations.raw.fresh.database,effects.database);
  assert.equal(effects.links.length,8);
  if (plan.manifest.job==='architecture') {
    assert.equal(Object.keys(commands.raw).length,22);
    assert.equal(Object.keys(commands.controls).length,17);
    for (const [trial,raw] of Object.entries(commands.raw)) {
      assert.equal(raw.schema,migrations.schema);
      assert.deepEqual(raw.database,effects.database);
      assert.equal(raw.name,trial);
      for (const link of commands.links.filter(l=>l.trial===trial)) {
        const call=raw.calls.find(c=>c.process===link.process);
        const event=call.trace.events[link.dispatch];
        assert.equal(link.task,event.task);
        assert.equal(link.pid,event.pid);
        const server=raw.server.find(r=>r.session_id===link.session && r.line_num===link.line);
        assert.equal(server.pid,link.pid);
        assert.equal(server.vxid,link.vxid);
        assert(server.message.endsWith(': '+(call.mode==='abort' && event.sql==='COMMIT;'?'ROLLBACK;':event.sql)));
      }
    }
    console.log(name, Object.keys(commands.raw).length,'trials',commands.links.length,'links',
      Object.keys(commands.controls).length,'adverse replays',rawSha256);
  }
}
const baseline=read('baseline'), architecture=read('architecture'), application=read('application');
assert.deepEqual(architecture.input,application.input);
assert.notEqual(architecture.evidence.backend.plan.execution,application.evidence.backend.plan.execution);
assert.equal(baseline.input.headCommit,'03dbec6d50585a8bd01f811608983baa84efd5de');
for (const [name,report] of Object.entries({baseline,application,architecture})) {
  verify(report,name);
  if (process.argv[4]) {
    const stored=JSON.parse(gunzipSync(readFileSync(join(process.argv[4],name+'.json.gz'))));
    verify(stored,'stored '+name);
    assert.equal(report.input.headTree,stored.input.headTree);
  }
}
