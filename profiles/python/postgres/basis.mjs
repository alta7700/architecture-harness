import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';
import { verifyInstallation } from '../node_modules/architecture-harness/dist/driver/installation.js';
import { verify,sha } from '../python/integrity.mjs';
import { resolvePython, profile } from '../discovery/policy.mjs';
import { intent, pending, transition } from '../discovery/intent.mjs';
import { guard,entry,initial } from '../discovery/migrations.mjs';

export const root=join(import.meta.dirname,'..');
export const python=join(root,'python/.venv/bin/python');
const read=path=>readFileSync(join(root,path));
const manifest=path=>JSON.parse(read(path));
const titles='202612260002_titles.sql';

export function pin() {
  const tools=verify(join(root,'python'));
  for (const [tool,hash] of Object.entries(tools.tools)) {
    const path=execFileSync('/usr/bin/which',[tool],{encoding:'utf8'}).trim();
    if(sha(readFileSync(path))!==hash) throw Error('Native pin mismatch '+tool);
  }
  const driver=verifyInstallation(read('runner.json'));
  const discovery=manifest('discovery.json'), postgres=manifest('postgres.json');
  if(discovery.producer!==postgres.producer || discovery.titles!==postgres.files[titles]) throw Error('Inconsistent producer');
  for(const [dir,files] of [['discovery',discovery.files],['postgres',postgres.files],['',discovery.runtime]]) {
    for(const [file,hash] of Object.entries(files)) {
      const path=join(dir,file);
      if(!lstatSync(join(root,path)).isFile() || sha(read(path))!==hash) throw Error('Changed kit '+path);
    }
  }
  return {producer:postgres.producer,driver:driver.installedSha256,worker:tools.worker,
    tools:tools.tools,node:process.version,postgres:digest(postgres),discovery:digest(discovery)};
}

export function basis(job,base,head) {
  const gaps=[],findings=[];
  const runner=pin();
  const adopted=resolvePython(base,head,findings,gaps,false);
  const authority=intent(base,head,adopted,true,findings,gaps);
  const {fixture,setup,titles:hash}=manifest('discovery.json');
  const history=[entry(initial,fixture[initial]),entry('db/migrations/'+titles,hash)];
  const migrations=guard(job,base,head,history,[],value=>value);
  for(const [path,expected] of Object.entries({...fixture,...setup}))
    for(const tree of [base,head]) if(sha(tree.read(path))!==expected) throw Error('Changed locked fixture '+path);
  for(const file of ['scripts/check','scripts/with-db','.python-version']) {
    if(!base.entries.has(file) || head.entries.get(file)?.oid!==base.entries.get(file).oid)
      throw Error('Untrusted test setup '+file);
  }
  if(adopted) {
    if (authority.grant) {
      if (authority.grant.runner!==digest(runner)) gaps.push('Unauthorized producer or tools');
    } else if (digest(base.json('.architecture/runner.json'))!==digest(runner)) {
      if (base.commit===transition.base && digest(base.json('.architecture/runner.json'))===digest(transition.inherited))
        gaps.push(pending);
      else gaps.push('Wrong installed producer or tools');
    }
    if (digest(history)!==digest(adopted.policy.migrations)) gaps.push('Wrong adopted migrations');
  }
  const binding={baseCommit:base.commit,baseTree:base.tree,headCommit:head.commit,headTree:head.tree,
    profile,runner,adopted:!!adopted,effectivePolicySha256:digest({adopted,authority,history,runner})};
  return {binding,authority,migrations,blocking:findings.map(x=>x.reason+' '+x.location),incomplete:gaps};
}
