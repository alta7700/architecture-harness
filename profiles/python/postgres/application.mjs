import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { git } from '../node_modules/architecture-harness/dist/driver/git.js';
import { safePath } from '../node_modules/architecture-harness/dist/core/public.js';

export function selection(base,head) {
  const changed=git('diff','--no-renames','--name-only','-z',base.commit,head.commit)
    .toString().split('\0').filter(Boolean);
  // Only changes to existing individual test files are independently selectable.
  const affected=changed.length>0 && changed.every(path=>
    /^tests\/(integration\/)?test_\w+\.py$/.test(path) && base.entries.has(path) && head.entries.has(path));
  return {changed,mode:affected?'affected':'full',tests:affected?changed:['tests']};
}

export function tasks(plan) {
  return {
    'locked-install':['uv','sync','--locked','--no-build','--no-python-downloads','--python',
      execFileSync('/usr/bin/which',['python3.14'],{encoding:'utf8'}).trim()],
    lint:['ruff','check','src','tests'],
    format:['ruff','format','--check','src','tests'],
    types:['mypy','--strict','src','tests'],
    domain:['python','-S','-m','unittest','tests.test_domain'],
    runtime:['pytest','-q','tests/test_runtime.py'],
    tests:['scripts/check',...plan.tests]
  };
}

export function application(base,head,plan) {
  const cwd=mkdtempSync('/private/tmp/ah-application-');
  const results=[];
  try {
    for (const [file,entry] of head.entries) {
      if(!safePath(file) || !/^(src|tests|db|scripts)\/|^(uv.lock|pyproject.toml|\.python-version)$/.test(file)) continue;
      if (file.startsWith('scripts/') && base.entries.get(file)?.oid!==entry.oid)
        throw Error('Changed project harness '+file);
      const dest=join(cwd,file);
      mkdirSync(dirname(dest),{recursive:true});
      writeFileSync(dest,head.read(file),{flag:'wx',mode:entry.mode==='100755'?0o755:0o644});
    }
    // No project code executes during locked installation. The pinned project is not a package.
    const policy='(version 1)(allow default)(deny network*)'+
      '(allow network-outbound (remote ip "localhost:*"))(allow network-inbound (local ip "localhost:*"))'+
      '(deny file-write*)(allow file-write* (subpath "'+cwd+'") (literal "/dev/null"))'+
      '(deny file-read* (subpath "/Users"))';
    for (const [name,command] of Object.entries(tasks(plan))) {
      const install=name==='locked-install';
      const env={LC_ALL:'C',PATH:install?process.env.PATH:join(cwd,'.venv/bin')+':/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin',
        DOCKER_CONTEXT:process.env.DOCKER_CONTEXT,DOCKER_ENDPOINT:process.env.DOCKER_ENDPOINT,
        HOME:install?process.env.HOME:cwd,TMPDIR:cwd,UV_OFFLINE:process.env.UV_OFFLINE,
        PYTHONPATH:name==='domain'?'src':undefined};
      const guarded=['sandbox-exec','-p',policy,...command];
      const [tool,...args]=install?command:name==='tests'?['scripts/with-db',...guarded]:guarded;
      const run=spawnSync(tool,args,{cwd,env,encoding:'utf8',timeout:180000,maxBuffer:4<<20});
      const clean=text=>text?.replaceAll(cwd,'<project>').replaceAll(process.env.HOME,'<home>') ?? '';
      results.push({name,command,exit:run.status,signal:run.signal,stdout:clean(run.stdout),stderr:clean(run.stderr)});
      if(install && run.status!==0) break;
    }
    return results;
  } finally {
    rmSync(cwd,{recursive:true,force:true});
  }
}
