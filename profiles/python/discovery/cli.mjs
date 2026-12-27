#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { digest, finish, safePath } from '../node_modules/architecture-harness/dist/core/public.js';
import { Snapshot } from '../node_modules/architecture-harness/dist/driver/git.js';
import { verifyInstallation } from '../node_modules/architecture-harness/dist/driver/installation.js';
import { verify, sha } from '../python/integrity.mjs';
import { profile, reference, resolvePython } from './policy.mjs';

import { guard, entry, initial } from './migrations.mjs';
import { intent } from './intent.mjs';
import { contracts } from './contracts.mjs';
import { measure, assess } from './budgets.mjs';
import { boundaries } from './boundaries.mjs';

const root = import.meta.dirname;
const kit = join(root, '../python');
const python = join(kit, '.venv/bin/python');
const read = path => readFileSync(join(root, path));
const args = process.argv.slice(2);
if (!args.includes('--profile')) await import('../node_modules/architecture-harness/dist/driver/cli.js');
else discover();

function installation() {
  const installed = verifyInstallation(read('../runner.json'));
  const pins = verify(kit);
  const manifest = JSON.parse(read('../discovery.json'));
  for (const [name, hash] of Object.entries(manifest.files)) {
    if (!lstatSync(join(root, name)).isFile() || sha(read(name)) !== hash)
      throw Error('Changed discovery worker ' + name);
  }
  for (const [name, hash] of Object.entries(manifest.runtime)) {
    const path = join(root,'..',name);
    if (!lstatSync(path).isFile() || sha(readFileSync(path)) !== hash)
      throw Error('Changed discovery runtime ' + name);
  }
  for (const [tool, hash] of Object.entries(pins.tools)) {
    const binary = execFileSync('/usr/bin/which', [tool], { encoding: 'utf8' }).trim();
    if (sha(readFileSync(binary)) !== hash) throw Error('Changed native tool ' + tool);
  }
  const {runtime, ...sources} = manifest;
  return { runner: installed.installedSha256, node: process.version, ...pins,
    runtimeSha256:digest(runtime), manifest:sources };
}

function snapshot(tree, side, scratch, plan, gaps) {
  const dir = join(scratch, side);
  const paths = [...tree.entries.keys()];
  const source = paths.filter(p => p.startsWith('src/'));
  const packages = source.filter(p => /^src\/[A-Za-z_]\w*\/__init__\.py$/.test(p)).map(p => p.split('/')[1]);
  const pkg = packages[0];
  const modules = source.filter(p => /^src\/\w+\/modules\/\w+\/public\.py$/.test(p));
  const facts = { revision: tree.commit, tree: tree.tree, files: {}, modules, packages, inventory: {},
    profileCandidate: pkg && paths.includes('pyproject.toml') ? profile : null, observations: {} };
  try {
    if (packages.length !== 1) throw Error('Expected one regular package under src/');
    if (!facts.profileCandidate || !modules.length) gaps.push(side + ': missing Python bindings');
    const db = paths.filter(p => p.startsWith('db/'));
    const fixture = plan.tools.manifest.fixture;
    const compatible = facts.fixture = pkg === 'library' && db.length === (plan.service ? 3 : 2) &&
      Object.entries(fixture).every(([path,hash]) => tree.entries.has(path) &&
        tree.entries.get(path).mode.startsWith('100') && sha(tree.read(path)) === hash);
    if (!paths.includes('uv.lock')) gaps.push(side + ': missing uv.lock');
    if (paths.some(p => p.endsWith('/pyproject.toml') || p.endsWith('/uv.lock')))
      gaps.push(side + ': unsupported nested Python workspace');
    for (const path of [...source, ...(compatible ? db : [])]) {
      if (!safePath(path) || (path.startsWith('src/') && !/^src\/\w+\/(\w+\/)*\w+\.py$/.test(path))) {
        gaps.push(side + ': unsupported snapshot entry ' + path);
        continue;
      }
      if (!tree.entries.get(path).mode.startsWith('100')) {
        gaps.push(side + ': nonregular source ' + path);
        continue;
      }
      const bytes = tree.read(path);
      const to = join(dir, path);
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, bytes, { flag: 'wx' });
      facts.files[path] = { blob: tree.entries.get(path).oid, sha256: sha(bytes) };
    }
    function worker(file, env = {}) {
      const bytes = execFileSync(python, ['-IB', join(root, file), pkg], {
        cwd: dir, timeout: 90000, maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, DOCKER_CONTEXT: process.env.DOCKER_CONTEXT, DOCKER_ENDPOINT:process.env.DOCKER_ENDPOINT, ...env }
      });
      return JSON.parse(bytes);
    }
    facts.graph = worker('graph.py');
    if (side === 'base') gaps.push(...facts.graph.gaps.map(g => 'base: ' + g));
    facts.metrics = measure(dir, facts.graph);
    if (side === 'base') gaps.push(...facts.metrics.gaps.map(g => 'base: ' + g));
    for (const variant of plan.variants) {
      const settings = { LIBRARY_PREVIEW: variant === 'preview' ? '1' : '0' };
      const where = side + '/' + variant;
      try {
        const policy = '(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny signal)' +
          '(deny file-read* (subpath "/Users"))(allow file-read* (subpath "' + dirname(root) + '"))';
        facts.inventory[variant] = JSON.parse(execFileSync('sandbox-exec', ['-p',policy,python,'-IB',
          join(root,'server.py'),'inventory',pkg], { cwd:join(dir,'src'), timeout:15000, stdio:'pipe',
          env:{ ...settings,DATABASE_URL:'postgresql://127.0.0.1:1/offline' } }));
      } catch {
        gaps.push(where + ': unresolved FastAPI composition');
      }
      if (!compatible || !process.env.AH_DISCOVERY_PORT || !process.env.AH_DISCOVERY_PASSWORD) {
        gaps.push(where + ': missing qualified live fixture or isolated database');
        continue;
      }
      try {
        const raw = worker('probe.py', { ...settings, SERVICE:plan.service?'1':'0', RETURN_TRIAL:side==='head' && plan.intent.transition?'1':'0', NODE_BINARY:process.execPath,
          AH_DISCOVERY_USER:process.env.AH_DISCOVERY_USER, AH_DISCOVERY_PORT:process.env.AH_DISCOVERY_PORT, AH_DISCOVERY_PASSWORD:process.env.AH_DISCOVERY_PASSWORD });
        facts.observations[variant] = raw;
        if (raw.response.status !== 201 || !raw.traces[1].calls.length)
          gaps.push(where + ': missing successful first-loan invocation');
      } catch {
        gaps.push(where + ': missing live HTTP observation');
      }
    }
  } catch (error) {
    gaps.push(side + ': ' + (error.status ? 'Missing required runtime observation' : error.message));
  }
  facts.rawSha256 = digest([facts.inventory,facts.observations]);
  return facts;
}

function bindings(facts) {
  return {
    profile: facts.profileCandidate, packages:facts.packages, composition:facts.inventory, imports: facts.graph?.edges, modules: facts.modules, files: facts.files,
    variants: Object.fromEntries(Object.entries(facts.observations).map(([name, raw]) =>
      [name, { registered: raw.traces[0].registrations, published: raw.export.body.paths,
        executed: raw.traces.slice(1).flatMap(t=>t.calls), status: raw.response.status }]))
  };
}

function diff(before, after) {
  const changes = [];
  function visit(path, a, b) {
    if (digest([a]) === digest([b])) return;
    if (a && b && [a, b].every(x => typeof x === 'object' && !Array.isArray(x))) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) visit([...path, key], a[key], b[key]);
    } else changes.push({ path, before: a ?? null, after: b ?? null });
  }
  visit([], before, after);
  return changes;
}

function discover() {
  const gaps = [], findings = [], required = [], results = [], evidence = {};
  let input = null, scratch, change = null;
  try {
    const [command, ...pairs] = args;
    const flags = new Map();
    for (let i = 0; i < pairs.length; i += 2) {
      const name = pairs[i];
      if (!['--base','--head','--profile','--format','--change','--revision'].includes(name) ||
          flags.has(name) || !pairs[i+1] || pairs[i+1].startsWith('--')) throw Error('Invalid flag ' + name);
      flags.set(name, pairs[i+1]);
    }
    if (!['onboard','check'].includes(command) || flags.get('--profile') !== profile ||
        flags.get('--format') !== 'json') throw Error('Expected onboard or check with explicit Python profile and JSON');
    if (flags.has('--revision')) {
      if (command !== 'onboard' || flags.has('--base') || flags.has('--head')) throw Error('Ambiguous revision');
      for (const k of ['--base','--head']) flags.set(k,flags.get('--revision'));
    }
    change = flags.get('--change') ?? null;
    const base = new Snapshot(flags.get('--base')), head = new Snapshot(flags.get('--head'));
    const adopted = resolvePython(base, head, findings, gaps, command === 'onboard');
    input = { baseCommit: base.commit, baseTree: base.tree, headCommit: head.commit, headTree: head.tree,
      profile, effectivePolicySha256: digest(adopted), lockBlob: base.entries.get('uv.lock')?.oid ?? null };
    evidence.adoption = adopted;
    const plan = { input, change, command, execution: randomUUID(), tools: installation(),
      reference, variants: ['normal','preview'] };
    const titles = 'db/migrations/202612260002_titles.sql';
    plan.service = base.entries.has(titles);
    plan.intent = intent(base,head,adopted,plan.service,findings,gaps);
    const backend = evidence.backend = { version: 1, plan };
    if ([base, head].some(tree => [...tree.entries.keys()].some(p =>
      p.startsWith('src/library/') || p.startsWith('db/')))) {
      try {
        backend.migrations = guard('architecture', base, head,
          [entry(initial, plan.tools.manifest.fixture[initial]),
            ...(plan.service ? [entry(titles,plan.tools.manifest.titles)] : [])], [], proof => proof);
      } catch (error) {
        findings.push({ rule:'GOV-01', severity:'error', id:'GOV-01:migrations',
          location:'db/migrations', reason:error.message });
        throw Error('Stopped before composition and candidate execution');
      }
    }
    scratch = mkdtempSync('/private/tmp/ah-discovery-');
    const before = backend.base = snapshot(base, 'base', scratch, plan, gaps);
    const after = backend.head = base.commit === head.commit ? before : snapshot(head, 'head', scratch, plan, gaps);
    const checked = boundaries(before, after, adopted, plan.intent.transition);
    backend.dispatch = checked.dispatch;
    backend.proposed = bindings(after);
    backend.diff = diff(bindings(before), backend.proposed);
    const expected = [...head.entries.keys()].filter(p => p.startsWith('src/'));
    const row = { rule: 'DEP-01', check: 'python-discovery', scope: 'project', expected };
    required.push(row);
    results.push({ schemaVersion: 1, check: row.check, scope: row.scope,
      observedInputSha256: digest(input), adapter: profile, tool: 'Grimp 3.17 + AST 3.14.3 + FastAPI 0.168.5',
      command: args, rawExit: 0, reporter: 'json', evidenceRef: '#/evidence/backend',
      covered: after.graph?.files ?? [], findings: checked.findings, unresolved: checked.gaps });
    const budgets = assess(after.metrics ?? { gaps: ['Missing measurements'], contexts: {}, functions: [] }, adopted);
    required.push({ ...row, rule: 'BUD-01', check: 'module-budgets' });
    results.push({ ...results[0], check: 'module-budgets', tool: 'Ruff 0.17.8 C901 + Grimp 3.17',
      findings: budgets.findings, unresolved: budgets.gaps });
    const contract = contracts(plan,before,after);
    backend.contracts = contract.variants;
    backend.links = plan.variants.flatMap(name => {
      const raw = after.observations[name];
      return Object.entries(plan.intent.inputs).flatMap(([id,{operation}])=>{
        const make = (kind,origin,witness) => ({ operation,obligation:name+'/'+operation,
          run:plan.execution,kind,origin,witness });
        const links = [];
        const index = checked.dispatch[name]?.findIndex(d=>d.operation===operation);
        const trace = checked.dispatch[name]?.[index];
        const path = 'dispatch/'+name+'/'+index;
        if (trace?.declaration.length===1) links.push(make('source','python-ast',path+'/declaration/0'));
        if (trace?.registered.length===1) links.push(make('registration','fastapi-router',path+'/registered/0'));
        const invoked = raw?.traces.findIndex(t=>t.operation===operation && t.calls.length);
        const live = 'head/observations/'+name+'/';
        if (invoked>0) links.push(make('execution','http-profile',live+'traces/'+invoked));
        const outcome = id==='issue' ? raw : raw?.[id];
        if (outcome?.caller) links.push(make('outcome','hey-api-http',live+(id==='issue'?'':id+'/')+'caller'));
        if (links.length!==4) gaps.push(name+': incomplete evidence links for '+operation);
        return links;
      });
    });
    required.push({ rule:'EVD-01', check:'public-contracts', scope:'project', expected:plan.variants });
    results.push({ ...results[0], check:'public-contracts', tool:'Hey API 0.99.0 + TypeScript 5.9.3',
      findings:contract.findings, unresolved:contract.gaps, covered:contract.covered });
    gaps.push('Discovery only: full Python readiness is not qualified');
  } catch (error) {
    gaps.push(error.message);
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
  const report = finish(change, input, required, results, evidence, findings, gaps);
  console.log(JSON.stringify(report));
  process.exitCode = report.verdict.exit;
}
