#!/usr/bin/env node
// Transport only for the synthetic 0.4.2 suites. Preserve the worker's actual arguments and exit.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const config = JSON.parse(readFileSync(join(import.meta.dirname, 'context.json')));
const { context, cli, endpoint, socket, label } = config;
const env = { ...process.env, DOCKER_CONTEXT: context, COPYFILE_DISABLE: '1' };
const docker = (args, opts = {}) => execFileSync(cli, ['--context',context,...args], {
  env, maxBuffer: 8 * 1024 * 1024, ...opts
});
const args = process.argv.slice(2);
if (args[0] === 'run') args.splice(1,0,'--label',label);
if (args[0] === 'volume' && args[1] === 'create') args.splice(2,0,'--label',label);
const mounts = args.filter(a => a.startsWith('type=bind,'));
if (args[0] === 'build') {
  // Bound registry stalls during remote dependency transfer. Leave npm ci,
  // dependency manifests, lifecycle restrictions and worker timeouts intact.
  const path = realpathSync(args.at(-1));
  if (args.length !== 3 || args[1] !== '--quiet' || !path.startsWith(realpathSync(tmpdir()) + '/harness-tools-'))
    throw Error('Unexpected image input');
  const recipe = readFileSync(join(path,'Dockerfile'),'utf8');
  const original = 'RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund';
  if (!recipe.includes(original)) throw Error('Unexpected install command');
  const input = recipe.replace('RUN npm ci ', 'RUN npm ci --loglevel=http --fetch-retries=0 --fetch-timeout=20000 ');
  process.stdout.write(docker(['build','--quiet','-f','-',path], {input}));
} else if (args[0] === 'port') {
  const address = docker(args).toString().trim();
  if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Expected private database port');
  // The run's own control connection owns these forwards and closes them at exit.
  execFileSync('/usr/bin/ssh', ['-S',socket,'-O','forward','-L',address + ':' + address, endpoint], {env});
  console.log(address);
} else if (!mounts.length) {
  const result = spawnSync(cli, ['--context',context,...args], { stdio:'inherit', env });
  process.exitCode = result.status ?? 2;
} else {
  if (args[0] !== 'run' || !args.includes('--network=none') || !args.includes('--read-only'))
    throw Error('Unexpected remote mount request');
  const volume = 'ah-observation-' + randomUUID();
  const staging = mkdtempSync(join(tmpdir(), 'stage-'));
  let created = false;
  try {
    for (const mount of mounts) {
      const match = /^type=bind,src=([^,]+),dst=\/(source|worker\.mjs|profile-worker\.mjs|terminal-evidence\.mjs|storefront-sdk\.mjs),readonly$/.exec(mount);
      if (!match) throw Error('Unexpected bind mount');
      const [,from,to] = match;
      const path = realpathSync(from);
      const allowed = to === 'source' ? path.startsWith(realpathSync(tmpdir()) + '/')
        : path.startsWith(realpathSync(env.HARNESS_GREENFIELD_TOOLS) + '/');
      if (!allowed) throw Error('Unexpected mount origin');
      cpSync(path, join(staging,to), { recursive:true, filter: file => {
        if (lstatSync(file).isSymbolicLink()) throw Error('Unexpected link in synthetic inputs');
        return true;
      }});
      args[args.indexOf(mount)] = 'type=volume,src=' + volume + ',volume-subpath=' + to + ',dst=/' + to + ',readonly';
    }
    const tar = execFileSync('tar', ['--no-xattrs','--no-acls','--no-fflags','-C',staging,'-cf','-','.'], {env, maxBuffer:8 * 1024 * 1024});
    docker(['volume','create','--label',label,volume]);
    created = true;
    docker(['run','--label',label,'--rm','-i','--network=none','--mount','type=volume,src='+volume+',dst=/files',
      'node@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d',
      'tar','--no-same-owner','-C','/files','-xf','-'], {input:tar});
    const result = spawnSync(cli, ['--context',context,...args], { stdio:'inherit', env });
    process.exitCode = result.status ?? 2;
  } finally {
    if (created) docker(['volume','rm',volume]);
    rmSync(staging, { recursive:true, force:true });
  }
}
