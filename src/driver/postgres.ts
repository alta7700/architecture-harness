import { navigationContract } from './navigation-contract.js';
import { createHash } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { digest, isGreenfield, requirements, safePath } from '../core/public.js';
import type { Finding } from '../core/public.js';
import { Snapshot } from './git.js';
import { greenfieldToolchain } from './greenfield.js';
import { verifyInstallation } from './installation.js';
import { resolvePolicy } from './policy.js';
import { adoptedTransition } from './transition.js';
import { ancestor } from './obligations.js';

type Effective = ReturnType<typeof resolvePolicy>;
type Entry = { mode: string; sha256: string; content: string };
type Plan = {
  version: number;
  store: string;
  directory: string;
  ordered: { path: string; version: number; sha256: string; mode: string }[];
  inputs: { path: string; sha256: string; mode: string }[];
  added: string[];
  sha256: string;
};

// The driver and PostgreSQL toolchain are separately installed and separately pinned packages.
export function postgresWorker(root: string, operation: string, request: unknown) {
  // Large review transcripts can stall when both sides of spawnSync use pipes.
  const dir = mkdtempSync(join(tmpdir(), 'harness-postgres-'));
  let fd;
  try {
    const file = join(dir, 'request.json');
    writeFileSync(file, JSON.stringify(request), { mode: 0o600 });
    fd = openSync(file, 'r');
    const run = spawnSync(process.execPath, [join(root, 'postgres-worker.mjs'), operation], {
      stdio: [fd, 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 570000,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        HARNESS_POSTGRES_URL: process.env.HARNESS_POSTGRES_URL
      }
    });
    if (run.error || run.status !== 0)
      throw Error(run.error?.message ?? (run.stderr.trim() || 'PostgreSQL verifier failed'));
    return JSON.parse(run.stdout);
  } finally {
    if (fd !== undefined) closeSync(fd);
    rmSync(dir, { recursive: true, force: true });
  }
}

function migrationEntries(snapshot: Snapshot, directory: string, inputs: string[]) {
  const paths = new Set(inputs);
  for (const p of snapshot.entries.keys()) {
    if (p === directory || p.startsWith(directory + '/')) paths.add(p);
  }
  const entries: Record<string, Entry> = Object.create(null);
  for (const path of paths) {
    if (!safePath(path)) throw Error('Invalid migration path: ' + path);
    const entry = snapshot.entries.get(path);
    if (!entry) continue;
    const bytes = snapshot.read(path);
    entries[path] = {
      mode: entry.mode,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      content: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    };
  }
  return entries;
}

export function postgresPlan(base: Snapshot, head: Snapshot, effective: Effective) {
  ancestor(base.commit, head.commit);
  const config = effective.policy.greenfield;
  if (!config || !isGreenfield(effective.policy.profile))
    throw Error('Expected a greenfield PostgreSQL project');
  const pin = verifyInstallation(base.read('.architecture/runner.json'));
  const root = realpathSync(process.env.HARNESS_GREENFIELD_TOOLS ?? '');
  if (!isDeepStrictEqual(greenfieldToolchain(root), config.toolchain))
    throw Error('PostgreSQL toolchain pin mismatch');
  const installed = JSON.parse(readFileSync(join(root, 'npm-shrinkwrap.json'), 'utf8'));
  const projectLock = base.json('package-lock.json');
  const migrator = 'node_modules/node-pg-migrate';
  if (
    !installed.packages[migrator]?.integrity ||
    projectLock.packages?.[migrator]?.integrity !== installed.packages[migrator].integrity
  )
    throw Error('The project and checker must pin the same PostgreSQL migrator');
  const ownership = JSON.parse(effective.overrides.get(config.ownership)!.toString());
  const baseOwnership = base.json(config.ownership);
  const migrations = base.json('.architecture/migrations.json');
  const directory: string = postgresWorker(root, 'directory', migrations);
  const paths = [...Object.keys(baseOwnership.migrations), ...Object.keys(ownership.migrations)];
  const baseEntries = migrationEntries(base, directory, paths),
    headEntries = migrationEntries(head, directory, paths);
  const active = effective.transition;
  const candidate = active?.mode === 'candidate' ? active : null;
  adoptedTransition(base);
  if (active?.mode === 'baseline') {
    const projected = { ...baseEntries };
    for (const migration of active.migrationAdditions) {
      projected[migration.path] = {
        mode: '100644',
        sha256: migration.sha256,
        content: active.files.get(migration.path)!.toString()
      };
    }
    const future = JSON.parse(active.files.get(config.ownership)!.toString());
    postgresWorker(root, 'plan', {
      base: baseEntries,
      head: projected,
      migrations,
      baseOwnership,
      ownership: future,
      transition: active
    });
  }
  const transition = candidate;
  const catalog = candidate?.catalog ?? ownership.databaseSchema;
  if (
    !catalog ||
    catalog.version !== 1 ||
    ![catalog.schemaSha256, catalog.businessSchemaSha256].every(
      (s: unknown) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
    )
  )
    throw Error('Missing reviewed version 1 PostgreSQL catalog fingerprints');
  const headPlan: Plan = postgresWorker(root, 'plan', {
    base: baseEntries,
    head: headEntries,
    baseOwnership,
    ownership,
    migrations,
    transition
  });
  const basePlan: Plan = candidate
    ? postgresWorker(root, 'plan', {
        base: baseEntries,
        head: baseEntries,
        baseOwnership,
        ownership: baseOwnership,
        migrations
      })
    : headPlan;
  const receipt = {
    version: 1,
    origin: effective.adoption.origin,
    effectivePolicySha256: effective.policyHash,
    producer: pin.producer.revision,
    transition: candidate?.identity ?? null,
    migration: headPlan,
    expected: catalog,
    history: ownership.histories
  };
  return {
    root,
    receipt,
    candidate,
    qualification: {
      basePlan,
      headPlan,
      baseEntries,
      headEntries,
      baseOwnership,
      ownership,
      transition,
      migrations,
      packageRoot: root
    }
  };
}

export type PostgresPlan = Awaited<ReturnType<typeof postgresPlan>>;

export async function observePostgres(context: PostgresPlan) {
  const { root, qualification, receipt } = context;
  return postgresWorker(root, 'observe', {
    ownership: qualification.ownership,
    expected: receipt.expected,
    plan: qualification.headPlan,
    migrations: qualification.migrations
  });
}

export function qualifyPostgres(context: PostgresPlan) {
  return postgresWorker(context.root, 'qualify', context.qualification);
}

type SharedCommand = {
  owner: string;
  operation: string;
  participants: { owner: string; access?: string }[];
  preconditions: string[];
  isolation: string;
};

export function transactionCommands(effective: Effective): SharedCommand[] {
  const path = effective.policy.greenfield!.transactions;
  return JSON.parse(effective.overrides.get(path)!.toString()).commands;
}

export function sharedBindings(effective: Effective) {
  const config = effective.policy.greenfield!;
  const probes = JSON.parse(effective.overrides.get(config.transactionProbes)!.toString());
  return transactionCommands(effective)
    .filter((command) => command.participants)
    .map((command) => {
      const id = command.owner + '.' + command.operation;
      const recipe = probes.commands[id];
      if (!recipe?.shared) throw Error('Missing reviewed shared-transaction recipe for ' + id);
      return { command, id, recipe };
    });
}

type SharedRecipe = { shared: { recovery?: { claim?: unknown }; parentLock?: unknown; persistedReceipt?: unknown } };

export function scopedProofVersion(command: SharedCommand, recipe: SharedRecipe) {
  const selected = command.participants.some((p) => p.access === 'read') || Boolean(recipe.shared.recovery?.claim);
  const version = selected ? (recipe.shared.persistedReceipt ? 3 : 2) : undefined;
  if (Object.hasOwn(recipe.shared, 'parentLock') && version !== 2)
    throw Error('Parent lock requires a revision-bound version 2 transaction');
  return version;
}

export function sharedProof(
  base: Snapshot, head: Snapshot, effective: Effective, context: PostgresPlan, command: SharedCommand,
  recipe: SharedRecipe
) {
  if (!scopedProofVersion(command, recipe)) return;
  const row = requirements(effective.policy, [...head.entries.keys()]).find(
    (r) => r.check === 'postgres-write-ownership'
  );
  if (!row) throw Error('Missing PostgreSQL ownership requirement');
  return postgresWorker(context.root, 'shared-plan', {
    command, recipe,
    binding: context.qualification.ownership,
    files: Object.fromEntries(row.expected.map((path) => [path, head.read(path).toString()])),
    publicEntries: Object.fromEntries(Object.entries(effective.policy.contexts).map(
      ([owner, ctx]) => [owner, [ctx.publicEntry, ...(ctx.publicEntries ?? [])]]
    )),
    proofContext: { base: base.commit, head: head.commit, schema: digest(context.receipt) }
  });
}

export async function postgresCommand(args: string[]) {
  try {
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        base: { type: 'string' },
        head: { type: 'string' },
        change: { type: 'string' },
        format: { type: 'string' }
      }
    });
    const [stage] = positionals;
    if (
      positionals.length !== 1 ||
      !['plan', 'prepare', 'observe', 'qualify'].includes(stage) ||
      values.format !== 'json'
    )
      throw Error('Expected schema plan, prepare, observe or qualify with explicit Git revisions');
    const base = new Snapshot(values.base ?? ''),
      head = new Snapshot(values.head ?? '');
    const selected = base.entries.has('.architecture/active-change')
      ? base.read('.architecture/active-change').toString().trim()
      : null;
    const change = values.change ?? (base.commit === head.commit ? null : selected);
    if (change && change !== selected) throw Error('Change differs from the accepted selector');
    const findings: Finding[] = [],
      problems: string[] = [];
    const effective = resolvePolicy(base, head, change, findings, problems);
    if (findings.length || problems.length)
      throw Error([...findings.map((f) => f.id), ...problems].join(', '));
    const context = await postgresPlan(base, head, effective);
    const { receipt, candidate, qualification } = context;
    const { headPlan, headEntries } = qualification;
    let observed, verification;
    if (stage === 'prepare') postgresWorker(context.root, 'prepare', qualification);
    if (stage === 'qualify') {
      if (!candidate) throw Error('Qualification requires an active schema transition');
      verification = qualifyPostgres(context);
    }
    if (stage === 'observe' || stage === 'prepare') observed = await observePostgres(context);
    const nxPath = '.architecture/nx-tasks.json';
    const nxBytes =
      effective.overrides.get(nxPath) ?? (base.entries.has(nxPath) ? base.read(nxPath) : null);
    const shared = sharedBindings(effective).map(({ command, id, recipe }) => {
      const proof = sharedProof(base, head, effective, context, command, recipe);
      return {
        ...recipe.shared,
        ...(proof ? { proof } : {}),
        command: id,
        participants: command.participants,
        preconditions: command.preconditions,
        isolation: command.isolation
      };
    });
    const first = headPlan.added[0];
    const firstTable = first
      ? postgresWorker(context.root, 'first-table', headEntries[first].content)
      : null;
    const qualificationInputs = {
      firstTable,
      priorCatalog: qualification.baseOwnership.databaseSchema,
      previousCommands: Object.keys(base.json(effective.policy.greenfield!.transactionProbes).commands),
      privileges: candidate?.expectedPrivileges ?? [],
      priorHistory: qualification.baseOwnership.histories,
      priorTables: Object.keys(qualification.baseOwnership.owners),
      allTables: Object.keys(qualification.ownership.owners),
      seeds: candidate?.qualification ?? null
    };
    const result = {
      transactionCommands: transactionCommands(effective).map((command) => command.owner + '.' + command.operation),
      shared,
      qualificationInputs,
      base: base.commit,
      head: head.commit,
      tree: head.tree,
      change,
      schema: receipt,
      observed,
      verification,
      approvedPaths: candidate ? [...candidate.files.keys()] : [],
      ...(effective.policy.greenfield?.navigation && { navigation: navigationContract(effective.policy) }),
      nx: nxBytes ? JSON.parse(nxBytes.toString()) : null,
      receiptSha256: digest(receipt)
    };
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
    process.exitCode = 2;
  }
}
