import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dependencyImage, materialize } from './container.mjs';
import { mkdtempSync, realpathSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { programFor, virtual } from './typescript-project.mjs';
const postgresImage = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
function docker(args, input, timeout = 90000) {
  const r = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    timeout,
    killSignal: 'SIGKILL',
    maxBuffer: 16 * 1024 * 1024
  });
  if (r.error || r.status !== 0)
    throw Error('Transaction worker unavailable: ' + (r.error?.message ?? r.stderr.slice(-500)));
  return r.stdout.trim();
}
function split(selector) {
  if (typeof selector !== 'string' || !/^[\w./-]+#[A-Za-z_$][\w$]*$/.test(selector))
    throw Error('Invalid production selector');
  return selector.split('#');
}
function boundDeclarations(program, command) {
  const checker = program.getTypeChecker();
  function exported(selector) {
    const [file, name] = split(selector);
    const source = program.getSourceFile(virtual + file);
    const module = source && checker.getSymbolAtLocation(source);
    let symbol = module && checker.getExportsOfModule(module).find((s) => s.name === name);
    if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    return symbol?.declarations?.[0];
  }
  const seen = new Set(),
    pending = [exported(command.entry)];
  while (pending.length) {
    const decl = pending.pop();
    if (!decl || seen.has(decl)) continue;
    seen.add(decl);
    function follow(node) {
      if (ts.isIdentifier(node)) {
        let symbol = checker.getSymbolAtLocation(node);
        if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        const next = symbol?.declarations?.[0];
        if (
          next &&
          (ts.isFunctionDeclaration(next) ||
            ts.isInterfaceDeclaration(next) ||
            ts.isTypeAliasDeclaration(next) ||
            ts.isVariableDeclaration(next)) &&
          next.getSourceFile().fileName.startsWith(virtual) &&
          !seen.has(next)
        )
          pending.push(next);
      }
      ts.forEachChild(node, follow);
    }
    follow(decl);
  }
  return ['useCase', 'port', 'adapter', 'repository', 'unitOfWork'].filter(
    (key) => !seen.has(exported(command[key]))
  );
}
function commandSites(command, files, ownership, program) {
  const gaps = boundDeclarations(program, command).map((field) => ({
      location: command[field],
      reason: 'Bound ' + field + ' cannot be traced from the public command factory'
    })),
    sites = [];
  for (const field of ['entry', 'useCase', 'port', 'adapter', 'repository', 'unitOfWork', 'transactions']) {
    const [file, name] = split(command[field]);
    const src = ts.createSourceFile(file, files[file] ?? '', ts.ScriptTarget.Latest, true);
    const decl = src.statements.find(
      (s) => s.name?.text === name && s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    );
    if (!decl) {
      gaps.push({ location: file, reason: 'Missing bound ' + field + ' ' + name });
      continue;
    }
    if (field !== 'repository') continue;
    const start = src.getLineAndCharacterOfPosition(decl.getStart()).line + 1;
    const end = src.getLineAndCharacterOfPosition(decl.end).line + 1;
    for (const site of ownership.sites ?? []) {
      const line = Number(site.location.slice(file.length + 1));
      if (site.location.startsWith(file + ':') && line >= start && line <= end && site.effects.length) {
        let calls = [];
        function find(node) {
          if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'query'
          ) {
            const first = src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;
            const last = src.getLineAndCharacterOfPosition(node.end).line + 1;
            if (first <= line && line <= last) calls.push(file + ':' + first);
          }
          ts.forEachChild(node, find);
        }
        find(decl);
        sites.push({ ...site, callLocation: calls.length === 1 ? calls[0] : null });
      }
    }
    for (const target of command.writes)
      if (!sites.some((s) => s.effects.some((e) => e.table === target)))
        gaps.push({ location: file, reason: 'Unresolved transaction participant for ' + target });
  }
  return { gaps, sites };
}
export async function checkTransactions({ files, sources, manifests, inventory, probes, ownership }) {
  const blocking = [],
    gaps = [],
    observed = [];
  const commands = inventory.commands ?? [];
  if (!commands.length) gaps.push({ location: 'UOW-01', reason: 'Empty transactional command inventory' });
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'harness-participation-')));
  let db, volume, admin, image;
  try {
    chmodSync(dir, 0o755);
    materialize(dir, files);
    image = dependencyImage(manifests);
    const name = 'harness-uow-' + randomUUID();
    admin = randomBytes(24).toString('hex');
    volume = docker(['volume', 'create', name]);
    db = docker([
      'run',
      '--rm',
      '-d',
      '--network=none',
      '--name',
      name,
      '--mount',
      'type=volume,src=' + volume + ',dst=/var/run/postgresql',
      '--tmpfs',
      '/var/lib/postgresql:rw,nosuid,nodev,size=256m',
      '-e',
      'POSTGRES_PASSWORD=' + admin,
      '-e',
      'POSTGRES_DB=harness_test',
      '-e',
      'POSTGRES_INITDB_ARGS=--auth-local=scram-sha-256 --auth-host=scram-sha-256',
      postgresImage
    ]);
    const sql = (q) =>
      docker(
        [
          'exec',
          '-i',
          '-e',
          'PGPASSWORD=' + admin,
          db,
          'psql',
          '-XAtqw',
          '-v',
          'ON_ERROR_STOP=1',
          '-U',
          'postgres',
          '-d',
          'harness_test'
        ],
        q
      );
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        ready =
          docker(['exec', db, 'cat', '/proc/1/comm']) === 'postgres' &&
          sql('select not pg_is_in_recovery()') === 't';
        if (ready) break;
      } catch {}
      await setTimeout(250);
    }
    if (!ready) throw Error('Fresh PostgreSQL database did not start');
    const password = randomBytes(24).toString('hex');
    sql("CREATE ROLE probe LOGIN PASSWORD '" + password + "'");
    sql("ALTER ROLE probe SET lock_timeout = '4s'; ALTER ROLE probe SET statement_timeout = '8s'");
    sql(probes.schemaFiles.map((f) => files[f] ?? '').join('\n'));
    sql(probes.grants);
    const coveredSites = new Set();
    const program = programFor(sources);
    for (const command of commands) {
      const id = command.owner + '.' + command.operation,
        recipe = probes.commands[id];
      if (!recipe) {
        gaps.push({ location: id, reason: 'Missing transaction probe' });
        continue;
      }
      const staticSites = commandSites(command, files, ownership, program);
      gaps.push(...staticSites.gaps);
      for (const s of staticSites.sites) coveredSites.add(s.location);
      const location = staticSites.sites[0]?.location ?? command.repository;
      let missingScopedWrite = false;
      const initialViolations = blocking.length;
      for (const mode of ['success', 'rollback', 'late']) {
        sql(recipe.reset);
        const before = Number(sql(recipe.observe));
        const workerName = 'harness-uow-worker-' + randomUUID();
        const args = [
          'run',
          '--rm',
          '-i',
          '--name',
          workerName,
          '--network=none',
          '--read-only',
          '--cap-drop=ALL',
          '--security-opt=no-new-privileges',
          '--pids-limit=64',
          '--memory=512m',
          '--user=65534:65534',
          '--tmpfs',
          '/scratch:rw,nosuid,nodev,size=120m,mode=1777',
          '--mount',
          'type=bind,src=' + dir + ',dst=/source,readonly',
          '--mount',
          'type=volume,src=' + volume + ',dst=/db,readonly',
          '--mount',
          'type=bind,src=' +
            fileURLToPath(new URL('./transaction-worker.mjs', import.meta.url)) +
            ',dst=/worker.mjs,readonly',
          image,
          'node',
          '--disable-warning=ExperimentalWarning',
          '/worker.mjs'
        ];
        let result;
        try {
          result = JSON.parse(docker(args, JSON.stringify({ command, recipe, mode, password })));
        } catch (error) {
          // A killed client may leave its daemon-side process running.
          if (docker(['ps', '-aq', '--filter', 'name=^/' + workerName + '$']))
            docker(['container', 'rm', '--force', workerName]);
          throw error;
        }
        const after = Number(sql(recipe.observe));
        const begin = result.statements.find((s) => s.command === 'BEGIN' && !s.inCallback);
        const participating = result.statements.filter((s) => s.inCallback);
        if (!begin?.transaction)
          gaps.push({ location, reason: id + ' lacks a verified initial transaction' });
        else if (
          participating.some(
            (s) =>
              (s.transaction && s.transaction !== begin.transaction) ||
              ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(s.command)
          )
        )
          blocking.push({
            location,
            reason: id + ' changed the active PostgreSQL transaction within the application callback'
          });
        observed.push({ command: id, mode, location, before, after, trace: result });
        if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) || before !== 0)
          gaps.push({ location, reason: id + ' ' + mode + ' lacks a clean database witness' });
        else if (mode !== 'success' && after !== before)
          blocking.push({ location, reason: id + ' wrote outside the active transaction during ' + mode });
        else if (
          mode === 'late' &&
          result.duringCompletion &&
          (!result.duringCompletion.refused || result.duringCompletion.dispatched > 0)
        )
          blocking.push({
            location,
            reason: id + ' retained a usable repository after the application callback'
          });
        else if (
          result.entered !== 1 ||
          result.completed !== 1 ||
          (mode === 'rollback' && !result.injected) ||
          (mode === 'success' && after !== 1) ||
          (mode === 'late' && (!result.refusedLate || !result.duringCompletion))
        )
          gaps.push({
            location,
            reason: id + ' ' + mode + ' lacks the required transaction or scoped SQL witness'
          });
        if (mode === 'success') {
          for (const field of ['entry', 'useCase', 'adapter', 'repository', 'unitOfWork', 'transactions']) {
            const [file, name] = split(command[field]);
            const src = program.getSourceFile(virtual + file);
            const decl = src?.statements.find((s) => s.name?.text === name);
            const matches = result.called.filter(
              (f) =>
                f.file === file &&
                f.name === name &&
                decl &&
                f.start >= decl.getFullStart() &&
                f.start <= decl.name.end
            );
            if (matches.length !== 1)
              gaps.push({
                location: command[field],
                reason: 'Unobserved bound ' + field + ' in the production command'
              });
          }
        }
        if (mode === 'success')
          missingScopedWrite = !staticSites.sites.every((s) =>
            result.statements.some((q) => q.sql === s.sql && q.locations.includes(s.callLocation))
          );
      }
      if (missingScopedWrite && blocking.length === initialViolations)
        gaps.push({ location, reason: id + ' has a write without an observed scoped session' });
    }
    for (const site of ownership.sites ?? [])
      if (site.effects.length && !coveredSites.has(site.location))
        gaps.push({ location: site.location, reason: 'Write outside the bound command inventory' });
    for (const g of ownership.gaps ?? [])
      if (g.location && Object.hasOwn(sources, g.location.split(':')[0]))
        gaps.push({ location: g.location, reason: 'Unresolved persistence participant: ' + g.reason });
  } catch (error) {
    gaps.push({ location: 'UOW-01', reason: error.message });
  } finally {
    try {
      if (db) docker(['container', 'stop', '-t', '1', db]);
    } catch {
      gaps.push({ location: 'UOW-01', reason: 'Database cleanup failed' });
    }
    try {
      if (volume) {
        // Docker may release the socket mount shortly after an auto-removed container exits.
        for (let attempt = 0; ; attempt++) {
          try {
            docker(['volume', 'rm', volume]);
            break;
          } catch (error) {
            if (attempt >= 15) throw error;
            await setTimeout(200);
          }
        }
      }
    } catch {
      gaps.push({ location: 'UOW-01', reason: 'Probe socket cleanup failed' });
    }
    rmSync(dir, { recursive: true, force: true });
  }
  return {
    exit: gaps.length ? 2 : blocking.length ? 1 : 0,
    covered: Object.keys(sources),
    postgresImage,
    observed,
    blocking,
    gaps
  };
}
