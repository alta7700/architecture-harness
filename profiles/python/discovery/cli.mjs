#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { digest, finish, safePath } from '../node_modules/architecture-harness/dist/core/public.js';
import { Snapshot, git } from '../node_modules/architecture-harness/dist/driver/git.js';
import { verifyInstallation } from '../node_modules/architecture-harness/dist/driver/installation.js';
import { verify, sha } from '../python/integrity.mjs';
import { profile, reference, resolvePython } from './policy.mjs';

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
  for (const [tool, hash] of Object.entries(pins.tools)) {
    const binary = execFileSync('/usr/bin/which', [tool], { encoding: 'utf8' }).trim();
    if (sha(readFileSync(binary)) !== hash) throw Error('Changed native tool ' + tool);
  }
  return { runner: installed.installedSha256, node: process.version, ...pins, manifest };
}

function snapshot(tree, side, scratch, plan, gaps) {
  const dir = join(scratch, side);
  const paths = [...tree.entries.keys()];
  const source = paths.filter(p => p.startsWith('src/'));
  const modules = source.filter(p => /^src\/library\/modules\/\w+\/public\.py$/.test(p));
  const facts = { revision: tree.commit, tree: tree.tree, files: {}, modules,
    profileCandidate: ['uv.lock', 'pyproject.toml', 'src/library/app/bootstrap/server.py']
      .every(p => paths.includes(p)) ? profile : null, observations: {} };
  try {
    const pinned = new Snapshot(reference);
    const db = paths.filter(p => p.startsWith('db/'));
    const required = [...pinned.entries.keys()].filter(p => p.startsWith('db/'));
    if (!facts.profileCandidate || !modules.length) throw Error('Missing Python service layout');
    if (digest(db) !== digest(required) || [...required, 'pyproject.toml', 'uv.lock']
      .some(p => tree.entries.get(p)?.oid !== pinned.entries.get(p)?.oid))
      throw Error('Unsupported database fixture or application lock');
    for (const path of [...source, ...db]) {
      if (!safePath(path) || (path.startsWith('src/') && !/^src\/library\/(\w+\/)*\w+\.py$/.test(path)))
        throw Error('Unsupported snapshot entry ' + path);
      const bytes = tree.read(path);
      const to = join(dir, path);
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, bytes, { flag: 'wx' });
      facts.files[path] = { blob: tree.entries.get(path).oid, sha256: sha(bytes) };
    }
    function worker(file, env = {}) {
      const bytes = execFileSync(python, ['-IB', join(root, file)], {
        cwd: dir, timeout: 60000, maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, DOCKER_CONTEXT: process.env.DOCKER_CONTEXT, ...env }
      });
      return JSON.parse(bytes);
    }
    facts.graph = worker('graph.py');
    if (side === 'base') gaps.push(...facts.graph.gaps.map(g => 'base: ' + g));
    facts.metrics = measure(dir, facts.graph);
    if (side === 'base') gaps.push(...facts.metrics.gaps.map(g => 'base: ' + g));
    const raw = worker('probe.py', {
      AH_DISCOVERY_PORT: process.env.AH_DISCOVERY_PORT,
      AH_DISCOVERY_PASSWORD: process.env.AH_DISCOVERY_PASSWORD
    });
    facts.observations.normal = raw;
    if (raw.response.status !== 201 || !raw.traces[1].calls.length)
      gaps.push(side + ': missing successful first-loan invocation');
  } catch (error) {
    gaps.push(side + ': ' + (error.status ? 'Missing required runtime observation' : error.message));
  }
  facts.rawSha256 = digest(facts.observations);
  return facts;
}

function bindings(facts) {
  return {
    profile: facts.profileCandidate, imports: facts.graph?.edges, modules: facts.modules, files: facts.files,
    variants: Object.fromEntries(Object.entries(facts.observations).map(([name, raw]) =>
      [name, { registered: raw.traces[0].registrations, published: raw.export.body.paths,
        executed: raw.traces[1].calls, status: raw.response.status }]))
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
      if (!['--base','--head','--profile','--format','--change'].includes(name) ||
          flags.has(name) || !pairs[i+1] || pairs[i+1].startsWith('--')) throw Error('Invalid flag ' + name);
      flags.set(name, pairs[i+1]);
    }
    if (!['onboard','check'].includes(command) || flags.get('--profile') !== profile ||
        flags.get('--format') !== 'json') throw Error('Expected onboard or check with explicit Python profile and JSON');
    change = flags.get('--change') ?? null;
    const base = new Snapshot(flags.get('--base')), head = new Snapshot(flags.get('--head'));
    const adopted = resolvePython(base, head, findings, gaps);
    input = { baseCommit: base.commit, baseTree: base.tree, headCommit: head.commit, headTree: head.tree,
      profile, effectivePolicySha256: digest(adopted), lockBlob: base.entries.get('uv.lock')?.oid ?? null };
    evidence.adoption = adopted;
    const plan = { input, change, command, execution: randomUUID(), tools: installation(),
      reference, operation: 'POST /loans', variants: ['normal'] };
    const backend = evidence.backend = { version: 1, plan };
    scratch = mkdtempSync('/private/tmp/ah-discovery-');
    const before = backend.base = snapshot(base, 'base', scratch, plan, gaps);
    const after = backend.head = base.commit === head.commit ? before : snapshot(head, 'head', scratch, plan, gaps);
    const checked = boundaries(before, after, adopted);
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
