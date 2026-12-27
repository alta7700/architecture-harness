// Offline custody check for complete packets. Live revalidation belongs to clean.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { sha as digest } from '../../../scripts/history.mjs';

const packets = process.argv.slice(2);
assert(packets.length,'Supply at least one packet directory');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const executions = new Set(), clusters = new Set();
const head = '26039a0a8bfcbfa451f6df2767bab52e260769d8';
let reference;
for (const dir of packets) {
  const bytes = name => readFileSync(join(dir,name));
  const json = name => JSON.parse(bytes(name+'.json'));
  const manifest = bytes('SHA256SUMS');
  const names = readdirSync(dir).filter(name=>name!=='SHA256SUMS');
  const expected = names.map(name=>hash(bytes(name))+'  '+name).sort();
  assert.deepEqual(manifest.toString().trimEnd().split('\n').sort(),expected);
  const result = json('result'), comparison = json('comparison');
  assert.equal(result.head,head);
  assert.equal(bytes('receive.txt').toString().trim(),'refs/ci/candidate '+head);
  assert.deepEqual(comparison.verdict,{exit:0,blocking:[],incomplete:[]});
  for (const [index,side] of ['receive','local'].entries()) {
    const audit = json(side);
    const {stable} = audit;
    reference ??= stable;
    assert.deepEqual(stable,reference);
    assert.equal(stable.binding.headCommit,head);
    assert.equal(digest(comparison.attempts),stable.attempts);
    assert.equal(comparison.runs[index].file,audit.postgres);
    assert.equal(comparison.runs[index].raw,audit.raw.architecture);
    const raw = name => gunzipSync(bytes(side+'-'+name+'.gz'));
    assert.deepEqual(JSON.parse(raw('pin.json')),stable.binding.runner);
    const reports = {};
    for (const [key,exit] of Object.entries({
      architecture:0,application:0,join:0,own:0,foreign:1,unknown:2,mixed:2
    })) {
      const file = raw(key+'.json');
      assert.equal(hash(file),audit.hashes[key]);
      assert.equal(raw(key+'.exit').toString(),exit+'\n');
      const report = reports[key] = JSON.parse(file);
      assert.equal(report.verdict.exit,exit);
      if (['architecture','application','join'].includes(key)) {
        const {sha256,...body}=report;
        assert.equal(digest(body),sha256);
        if (key==='join') continue;
        assert.deepEqual(report.context.binding,stable.binding);
        executions.add(report.execution);
      }
      const pg = (report.postgres ?? report).evidence.backend;
      assert.equal(digest(pg.payload),pg.rawSha256);
      assert.equal(pg.rawSha256,audit.raw[key]);
      executions.add(pg.plan.execution);
      clusters.add(pg.payload.checks.effects.database.cluster);
    }
    const {architecture,application}=reports;
    executions.add(architecture.discovery.evidence.backend.plan.execution);
    assert.equal(hash(JSON.stringify(architecture.postgres,null,2)+'\n'),audit.postgres);
    assert.deepEqual(reports.join.parts.map(p=>p.sha256),[architecture.sha256,application.sha256]);
  }
  console.log(bytes('versions.txt').toString().split('\n')[0],hash(manifest));
}
assert.equal(executions.size,18*packets.length,'Incomplete or reused executions');
assert.equal(clusters.size,12*packets.length,'Incomplete or reused clusters');
console.log('Matching stable reports',packets.length*2,'executions',executions.size,'clusters',clusters.size);
