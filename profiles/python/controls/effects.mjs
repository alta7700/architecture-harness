import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, commit, root, write, read } from './project.mjs';

const dir = 'src/library/modules/lending/infrastructure/';
const path = dir+'postgres.py', original = read(path);
const second = '202612260002_titles.sql';
write('db/migrations/'+second,readFileSync(join(checker,'postgres',second)));
const owned = 'UPDATE lending.permissions SET eligible=false WHERE reader=$1';
const foreign = 'UPDATE catalog.titles SET title=$1';
const upsert = 'INSERT INTO catalog.titles VALUES ($1,$1) ON CONFLICT(copy_id) DO UPDATE SET title=$1';
const cases = {
  safe:[0,owned,owned,`await self.sql.execute("WITH x AS (${owned} RETURNING *) SELECT * FROM x",request.reader)
            await self.sql.execute("INSERT INTO lending.copies VALUES ($1) ON CONFLICT(copy_id) DO UPDATE SET copy_id=$1",request.copy_id)`],
  foreign:[1,foreign,foreign,`await self.sql.execute("WITH x AS (${foreign} RETURNING *) SELECT 1", request.reader)
            await self.sql.execute("${upsert}", request.reader)`],
  interpolation:[1,owned,owned,`await self.sql.execute(f"UPDATE lending.permissions SET eligible=false WHERE reader='{request.reader}'")`],
  opaque:[2,owned,owned,`await self.sql.execute(f"DELETE FROM {request.reader}")
            await self.sql.execute(load())`],
  mutation:[2,owned,owned,`stmt = "SELECT 1"
            stmt += " + opaque()"
            await self.sql.execute(stmt)`],
  shadow:[2,owned,owned,`await self.sql.execute(stmt)`],
  mixed:[2,owned,foreign,`await self.sql.execute(load())
            await self.sql.execute(f"SELECT * FROM lending.permissions WHERE reader='{request.reader}'")`]
};
for (const [name,mutation] of Object.entries({
  tuple:'(stmt,) = ("DELETE FROM catalog.titles WHERE copy_id=$1",)',
  walrus:'if (stmt := "DELETE FROM catalog.titles WHERE copy_id=$1"): pass',
  loop:'for stmt in ["DELETE FROM catalog.titles WHERE copy_id=$1"]: pass'
})) cases[name]=[2,owned,owned,`stmt = "DELETE FROM lending.permissions WHERE reader=$1"
            ${mutation}
            await self.sql.execute(stmt,request.reader)`];
for (const [name,[exit,file,inline,more]] of Object.entries(cases)) {
  write(dir+'inactive.sql',file);
  write(path, 'from pathlib import Path\n'+original.replace('        permission =',`
        if request.key == "never-used":
            query = Path(__file__).with_name("inactive.sql").read_text() if request.reader else "${inline}"
            await self.sql.execute(query,request.reader)
            tail = " FOR SHARE" if request.key else " FOR UPDATE"
            await self.sql.row("SELECT reader FROM permissions WHERE reader=$1" + tail,request.reader)
            ${more}
        permission =`));
  if (name==='shadow') write(path,'stmt = "SELECT 1"\n'+read(path).replace('def protect(self, request: Request)','def protect(self, request: Request, stmt="SELECT 2")'));
  const run=spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),'architecture',base,commit(),'transition','effects-only'],
    {cwd:root,encoding:'utf8',maxBuffer:128<<20});
  writeFileSync(join(process.argv[3],name+'.json'),run.stdout);
  const r=JSON.parse(run.stdout), proof=r.evidence.backend.payload?.checks.effects;
  assert.equal(run.status,exit,run.stderr+JSON.stringify(r.verdict));
  assert(proof);
  assert(proof.links.some(l=>l.files[dir+'inactive.sql']));
  assert.equal(proof.links.filter(l=>l.sql.startsWith('SELECT reader FROM permissions')).length,2);
  assert(proof.links.every(l=>l.actor==='lending' && l.operation==='POST /loans'));
  if (name==='foreign') {
    assert.equal(proof.violations.length,5);
    assert.deepEqual(proof.links.find(l=>l.sql===upsert).effects.map(e=>e.action),['INSERT','UPDATE']);
  }
  if (['loop','tuple','walrus','mutation','shadow'].includes(name))
    assert(proof.gaps.some(g=>g.includes('mutated or shadowed SQL name stmt')));
  if (name==='mixed') assert.equal(r.verdict.blocking.length,2);
  if (name==='opaque') assert.equal(proof.gaps.length,2);
  console.log(name,run.status,proof.violations.length,proof.gaps.length);
}
unlinkSync(join(root,dir,'inactive.sql'));
symlinkSync('postgres.py',join(root,dir,'inactive.sql'));
const link=spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),'architecture',base,commit(),'transition','effects-only'],{cwd:root,encoding:'utf8'});
assert.equal(link.status,2);
assert(JSON.parse(link.stdout).verdict.incomplete.some(g=>g.includes('regular committed file')));
console.log('linked SQL file 2 before execution');
