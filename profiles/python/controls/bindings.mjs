// Reproduce the two review regressions on committed but unexecuted paths.
// Every case runs the installed entry point against an independent project tree.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, commit, root, read, write } from './project.mjs';

const path = 'src/library/modules/lending/infrastructure/postgres.py';
const original = read(path);
const second = '202612260002_titles.sql';
write('db/migrations/'+second,readFileSync(join(checker,'postgres',second)));
const safe = '"UPDATE lending.permissions SET eligible=false WHERE reader=$1"';
const foreign = '"UPDATE catalog.titles SET title=$1"';
const call = 'await self.sql.execute(query,request.reader)';
const cases = {
  carry: {
    exit:1, full:true, expected:[safe,foreign],
    body:[`query = ${safe}`, 'for _ in [1,2]:', '    '+call, `    query = ${foreign}`]
  },
  module: {
    exit:1, expected:[foreign],
    before:`query = ${safe}`, after:`query = ${foreign}`, body:[call]
  },
  closure: {
    exit:2, expected:[foreign],
    body:[`query = ${safe}`, 'def replace():', '    nonlocal query', `    query = ${foreign}`, 'replace()',call]
  },
  global: {
    exit:2, expected:[foreign],
    before:`query = ${safe}`, after:`def replace():\n    global query\n    query = ${foreign}`,
    body:['replace()',call]
  },
  shadowed: {
    exit:0, expected:[safe],
    before:`query = ${foreign}`, body:[`query = ${safe}`,call]
  },
  fragment: {
    exit:1, expected:[safe,foreign],
    body:[`tail = ${safe.replace('UPDATE ','')}`, 'for _ in [1,2]:',
      '    query = "UPDATE " + tail', '    '+call, `    tail = ${foreign.replace('UPDATE ','')}`]
  },
  repeating: {
    exit:1, expected:[safe,foreign],
    body:[`query = ${safe}`, 'for _ in request.reader:', '    '+call, `    query = ${foreign}`]
  },
  conditional: {
    exit:1, expected:[safe,foreign],
    body:[`query = ${safe}`,`if request.reader: query = ${foreign}`,call]
  },
  nested: {
    exit:0, expected:[safe],
    body:[`query = ${safe}`, 'def outer():', `    query = ${safe}`,
      '    def inner():', '        nonlocal query', `        query = ${foreign}`,
      '    inner()', 'outer()',call]
  },
  defaultArgument: {
    exit:2, expected:[safe],
    body:[`query = ${safe}`, `def replace(arg=(query := ${foreign})): pass`,call]
  },
  copied: {
    exit:1, expected:[foreign], before:`source = ${foreign}\nquery = source`,
    after:`source = ${safe}`, body:[call]
  },
  once: {
    exit:0, expected:[safe],
    body:[`query = ${safe}`, 'for _ in [1]:','    '+call,`    query = ${foreign}`]
  },
  unknown: {
    exit:2, expected:[safe],
    body:[`query = ${safe}`, 'for _ in [1,2]:','    '+call,'    query = load()']
  }
};
for (const [name,{exit,expected,before='',after='',body,full}] of Object.entries(cases)) {
  const inserted = `        if request.key == 'never-used':\n            ${body.join('\n            ')}\n`;
  write(path,before+'\n'+original.replace('        permission =',inserted+'        permission =')+'\n'+after+'\n');
  const head = commit();
  const run = spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),'architecture',base,head,'transition',
    full?'full':'effects-only'],{cwd:root,encoding:'utf8',maxBuffer:128<<20});
  writeFileSync(join(process.argv[3],name+'.json'),run.stdout);
  const report = JSON.parse(run.stdout);
  const {effects,commands} = report.evidence.backend.payload.checks;
  const variants = [...new Set(effects.links.filter(l=>l.site.function==='Repository.protect'
    && l.site.method==='self.sql.execute').map(l=>l.sql))];
  console.log(name,run.status,variants,report.verdict.incomplete);
  assert.equal(run.status,exit,run.stderr+JSON.stringify(report.verdict));
  for (const statement of expected) assert(variants.includes(JSON.parse(statement)));
  if (expected.includes(foreign)) assert(effects.violations.some(v=>v.includes('foreign UPDATE catalog.titles')));
  if (exit!==2) assert.deepEqual(variants.sort(),expected.map(value=>JSON.parse(value)).sort());
  if (exit===2) assert(effects.gaps.length);
  if (full) {
    assert.equal(commands.exit,0);
    assert.equal(Object.keys(commands.raw).length,22);
    assert(Object.values(commands.raw).every(trial=>trial.calls.every(c=>c.http.request.key!=='never-used')));
  }
}
