// A new Git history, package, operation and domain. No example decisions or shared objects.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
const dir = mkdtempSync('/private/tmp/discovery-root-');
const git = (...args) => execFileSync('git', ['-c','user.name=Fixture','-c','user.email=root@example.org',
  ...args],{cwd:dir,encoding:'utf8'}).trim();
const write = (file,text) => {
  const path = join(dir,file);
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,text);
};
const onboard = () => {
  git('add','.');
  const sha = git('commit-tree',git('write-tree'),'-m','Synthetic root');
  const run = spawnSync(process.execPath,[resolve(process.argv[2],'discovery/cli.mjs'),
    'onboard','--profile','greenfield-python@1','--revision',sha,'--format','json'],{cwd:dir,encoding:'utf8'});
  assert.equal(run.status,2,run.stderr);
  return JSON.parse(run.stdout);
};
try {
  git('init','-q','-b','dev');
  assert(onboard().verdict.incomplete.some(g => g.includes('one regular package')));
  write('pyproject.toml','[project]\nname="counter"\nversion="0.0.1"\n');
  for (const part of ['','app/','app/bootstrap/','modules/','modules/sales/','modules/sales/domain/'])
    write('src/counter/'+part+'__init__.py','');
  write('src/counter/app/bootstrap/server.py',`from fastapi import FastAPI
from counter.modules.sales.public import router as api
def create_app():
    app = FastAPI()
    app.include_router(api)
    return app
`);
  write('src/counter/modules/sales/public.py',`from fastapi import APIRouter
router = APIRouter()
@router.get("/sales")
async def totals(): return 3
`);
  write('src/counter/modules/sales/domain/value.py','import fastapi\n');
  const r = onboard();
  const facts = r.evidence.backend.head;
  assert.deepEqual(facts.packages,['counter']);
  assert.equal(facts.graph.edges[0].alias,'api');
  assert.equal(facts.inventory.normal.registrations[0].operation,'GET /sales');
  assert(facts.inventory.normal.schema.paths['/sales'].get);
  assert(r.adapterResults[0].findings.some(f => f.reason.includes('framework')));
  assert(r.verdict.incomplete.some(g => g.includes('qualified live fixture')));
  assert.equal(r.evidence.adoption,null);
  assert.notEqual(spawnSync('git',['cat-file','-e','03dbec6d50585a8bd01f811608983baa84efd5de'],{cwd:dir}).status,0);
  assert.equal(r.verdict.blocking.length,1);
  write('.architecture/project.json','{"profile":"greenfield-python@1"}');
  write('.architecture/adoption.json','{"maintainer":"author","reviewer":"other"}');
  const self = onboard();
  assert.equal(self.evidence.adoption,null);
  assert(self.verdict.incomplete.some(g => g.includes('cannot authorize')));
  write('src/extra/__init__.py','');
  assert(onboard().verdict.incomplete.some(g => g.includes('one regular package')));
  console.log('empty root 2, independent counter GET /sales discovered, direction retained 2');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
