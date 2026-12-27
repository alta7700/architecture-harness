import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [work,old,candidate]=process.argv.slice(2);
const matrix=join(work,'m'), packet=join(work,'packet');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const expected='5697cbd0c9733cc9db7ef91ed3592ec0dc456cbd324415cfdf666229554c0409';
const inspect = (side,revision) => {
  const file=name=>readFileSync(join(packet,side+'-'+name));
  const tap=readFileSync(join(matrix,side+'.tap'));
  const text=tap.toString();
  for(const [name,count] of Object.entries({tests:68,pass:68,fail:0,skipped:0,cancelled:0,todo:0}))
    assert(text.split('\n').includes('# '+name+' '+count),side+' '+name);
  const normalized=hash(readFileSync(join(packet,side+'.txt')));
  assert.equal(normalized,expected);
  const controls={};
  const counts=[0,0,0,0];
  for (const [kind,total] of Object.entries({ownership:12,contracts:10,transactions:11})) {
    const dir=join(matrix,side+'-results/controls',kind);
    const files=readdirSync(dir).sort();
    assert.equal(files.length,total);
    const summarize=items=>items.map(({owner,actor,table,reason})=>({owner,actor,table,reason}));
    controls[kind]=files.map(name=>{
      const {processExit,report}=JSON.parse(readFileSync(join(dir,name)));
      if(processExit===undefined) assert.equal(kind,'contracts');
      else {
        assert([0,1,2].includes(processExit));
        assert.equal(processExit,report.exit);
      }
      counts[processExit??3]++;
      return {name,exit:processExit??'direct',blocking:summarize(report.blocking),gaps:summarize(report.gaps)};
    });
  }
  assert.deepEqual(counts,[6,8,15,4]);
  const {stable,files,revision:actual}=JSON.parse(file('join.json'));
  assert.equal(actual,revision);
  for (const key of ['architecture','application']) {
    const bytes=gunzipSync(file(key+'.json.gz'));
    assert.equal(hash(bytes),files[key]);
    const report=JSON.parse(bytes);
    assert.equal(report.verdict.exit,stable.exits[key]);
    assert.equal((report.input?.headCommit??report.head),stable.head);
  }
  const joined=gunzipSync(file('joined.json.gz'));
  assert.equal(hash(joined),files.joined);
  assert.deepEqual(JSON.parse(joined),stable.joined);
  writeFileSync(join(packet,side+'-controls.json'),JSON.stringify(controls,null,2)+'\n');
  return {stable,controls,record:{revision,rawTapSha256:hash(tap),normalized,counts,files}};
};
const left=inspect('historical',old), right=inspect('candidate',candidate);
assert.deepEqual(left.stable,right.stable);
assert.deepEqual(left.controls,right.controls);
const comparison={historical:left.record,candidate:right.record,head:left.stable.head,
  tree:left.stable.tree,policy:left.stable.input.effectivePolicySha256,exits:left.stable.exits};
writeFileSync(join(packet,'comparison.json'),JSON.stringify(comparison,null,2)+'\n');
console.log(JSON.stringify(comparison,null,2));
