import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { digest, safePath } from '../core/public.js';
import type { Finding, Input, Policy, Required, Result } from '../core/public.js';
import { Snapshot } from './git.js';
import type { PostgresPlan } from './postgres.js';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

export function greenfieldToolchain(dir: string) {
  const root = realpathSync(dir);
  const files = readdirSync(root, { withFileTypes: true })
    .filter((f) => f.name.endsWith('.mjs') || ['npm-shrinkwrap.json', 'package.json'].includes(f.name))
    .sort((a, b) => (a.name < b.name ? -1 : a.name === b.name ? 0 : 1));
  if (!files.every((f) => f.isFile()) || !files.some((f) => f.name === 'worker.mjs'))
    throw Error('Incomplete installed greenfield toolchain');
  const content = files.map((f) => [f.name, sha(readFileSync(join(root, f.name)))]);
  return { contentSha256: digest(content), lockSha256: sha(readFileSync(join(root, 'npm-shrinkwrap.json'))) };
}

interface Observation {
  actor?: string;
  owner?: string;
  table?: string;
  location?: string;
  reason?: string;
}
interface WorkerReport {
  exit: number;
  covered: string[];
  gaps: Observation[];
  blocking: Observation[];
}
function runWorker(
  command: string,
  payload: unknown,
  expected: NonNullable<Policy['greenfield']>['toolchain']
) {
  const dir = process.env.HARNESS_GREENFIELD_TOOLS;
  if (!dir) throw Error('Select the independently installed greenfield toolchain');
  if (digest(greenfieldToolchain(dir)) !== digest(expected)) throw Error('Greenfield toolchain pin mismatch');
  const run = spawnSync(process.execPath, [join(realpathSync(dir), 'worker.mjs'), command], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      DOCKER_HOST: process.env.DOCKER_HOST,
      HARNESS_POSTGRES_URL: process.env.HARNESS_POSTGRES_URL
    },
    input: JSON.stringify(payload),
    encoding: 'utf8',
    timeout: 570000,
    maxBuffer: 32 * 1024 * 1024
  });
  const result: WorkerReport = JSON.parse(run.stdout || 'null');
  if (
    !result ||
    ![0, 1, 2].includes(result.exit) ||
    result.exit !== run.status ||
    ![result.gaps, result.blocking, result.covered].every(Array.isArray) ||
    result.exit !== (result.gaps.length ? 2 : result.blocking.length ? 1 : 0)
  )
    throw Error('Missing or inconsistent ' + command + ' observation');
  return result;
}

export function projectOwnership(
  head: Snapshot,
  policy: Policy,
  input: Input,
  rows: Required[],
  approved: Map<string, Buffer>
) {
  const config = policy.greenfield!;
  const row = rows.find((r) => r.rule === 'OWN-01' && r.check === 'postgres-write-ownership');
  if (!row) throw Error('Missing required PostgreSQL ownership capability');
  const file = config.ownership;
  const binding = approved.get(file);
  if (!binding) throw Error('Missing adopted ownership inventory ' + file);
  const files = Object.fromEntries(row.expected.map((path) => [path, head.read(path).toString()]));
  const parsed = JSON.parse(binding.toString());
  const migrations = Object.keys(parsed.migrations ?? {}).filter((p) => safePath(p) && head.entries.has(p));
  const migrationFiles = Object.fromEntries(migrations.map((p) => [p, head.read(p).toString()]));
  const raw = runWorker('ownership', { binding: parsed, files, migrationFiles }, config.toolchain);
  const findings: Finding[] = raw.blocking.map((b) => ({
    rule: row.rule,
    severity: 'error',
    target: b.table,
    location: b.location!,
    id: [row.rule, b.location, b.actor, b.table].join(':'),
    reason: b.actor + ' writes ' + b.table + ' owned by ' + b.owner
  }));
  const result: Result = {
    schemaVersion: 1,
    check: row.check,
    scope: row.scope,
    observedInputSha256: digest(input),
    adapter: 'greenfield-postgres@0.1.0',
    tool: 'libpg-query@18.3.0 + typescript@5.9.3 + PostgreSQL 18',
    command: ['greenfield-toolchain', 'ownership'],
    rawExit: raw.exit,
    reporter: 'json',
    evidenceRef: '#/evidence/ownership',
    covered: raw.covered,
    findings,
    unresolved: raw.gaps.map((g) => [g.location, g.reason].filter(Boolean).join(' — '))
  };
  return { result, raw };
}

export function projectContracts(
  base: Snapshot,
  head: Snapshot,
  policy: Policy,
  input: Input,
  rows: Required[],
  approved: Map<string, Buffer>,
  feature: unknown
) {
  const config = policy.greenfield!;
  const row = rows.find((r) => r.rule === 'EVD-01' && r.check === 'public-contracts');
  if (!row) throw Error('Missing public-contract verification scope');
  const bytes = approved.get(config.contracts);
  if (!bytes) throw Error('Missing adopted HTTP binding');
  const binding = JSON.parse(bytes.toString());
  if (policy.profile === 'greenfield-astro@0.1.0') {
    const react = config.workspaces.find((w) => w.role === 'react');
    if (
      !binding.storefront ||
      (react
        ? binding.clientConfig !== react.config ||
          !safePath(binding.clientTypes) ||
          !binding.clientTypes.startsWith(react.root + '/')
        : binding.clientConfig || binding.clientTypes)
    )
      throw Error('Missing or inconsistent client compiler binding for adopted frontend workspaces');
  }
  const paths = [
    binding.server.file,
    ...(binding.clientTypes || !binding.storefront ? [binding.clientTypes, binding.clientConfig] : []),
    binding.schema,
    ...[binding.registry, binding.entry].map((s) => String(s).split('#')[0])
  ];
  if (!paths.every(safePath)) throw Error('Invalid public-contract binding path');
  const manifests = Object.fromEntries(
    ['package.json', 'package-lock.json', ...config.workspaces.map((w) => w.manifest)].map((p) => {
      const file = approved.get(p);
      if (!file) throw Error('Missing accepted dependency input ' + p);
      return [p, file.toString()];
    })
  );
  const sources = Object.fromEntries(row.expected.map((p) => [p, head.read(p).toString()]));
  const files: Record<string, string | { base64: string }> = { ...sources, ...manifests };
  if (binding.storefront) {
    const site = config.workspaces.find((w) => w.role === 'astro');
    if (
      !site ||
      binding.storefront.sdk !== config.generatedRoot ||
      binding.storefront.root + '/src' !== site.root ||
      !safePath(binding.storefront.config) ||
      !approved.has(binding.storefront.config)
    )
      throw Error('Missing adopted storefront binding');
    const storefront = binding.storefront;
    if (
      new URL(storefront.apiOrigin).origin !== storefront.apiOrigin ||
      !/^https?:/.test(storefront.apiOrigin) ||
      !/^\/[A-Za-z0-9_/-]*\/$/.test(storefront.apiPath) ||
      ![storefront.buildAdapter, storefront.browserAdapter].every(
        (p) => safePath(p) && p.startsWith(site.root + '/')
      ) ||
      storefront.buildAdapter === storefront.browserAdapter ||
      !Array.isArray(storefront.pages) ||
      !storefront.pages.length ||
      !storefront.callers ||
      Object.keys(storefront.callers).length !== storefront.pages.length ||
      !storefront.pages.every(
        (p: string) =>
          safePath(p) && p.startsWith(site.root + '/pages/') && Array.isArray(storefront.callers[p])
      )
    )
      throw Error('Incomplete adopted page, caller or owned API binding');
    files[binding.storefront.config] = approved.get(binding.storefront.config)!.toString();
    if (!safePath(binding.storefront.audit) || !approved.has(binding.storefront.audit))
      throw Error('Missing adopted route inventory hook');
    files[binding.storefront.audit] = approved.get(binding.storefront.audit)!.toString();
    for (const p of head.entries.keys())
      if (p.startsWith(site.root + '/')) files[p] = head.read(p).toString();
  }
  for (const p of [...paths, ...config.assets, ...config.workspaces.map((w) => w.config)])
    files[p] = /\.(?:png|webp|jpe?g|avif)$/.test(p)
      ? { base64: head.read(p).toString('base64') }
      : head.read(p).toString();
  const raw = runWorker(
    'contracts',
    {
      binding,
      files,
      sources,
      manifests,
      baseline: base.json(binding.schema),
      feature,
      assets: config.assets
    },
    config.toolchain
  );
  const findings: Finding[] = raw.blocking.map((b) => ({
    rule: row.rule,
    severity: 'error',
    location: b.location!,
    reason: b.reason!,
    id: [row.rule, row.check, b.location, b.reason].join(':')
  }));
  const result: Result = {
    schemaVersion: 1,
    check: row.check,
    scope: row.scope,
    observedInputSha256: digest(input),
    adapter: 'greenfield-http@0.1.0',
    tool: binding.storefront
      ? 'Hono OpenAPI + Hey API Fetch SDK + AstroCheck + TypeScript'
      : 'Hono OpenAPI + openapi-typescript + TypeScript',
    command: ['greenfield-toolchain', 'contracts'],
    rawExit: raw.exit,
    reporter: 'json',
    evidenceRef: '#/evidence/contracts',
    covered: raw.covered,
    findings,
    unresolved: raw.gaps.map((g) => [g.location, g.reason].filter(Boolean).join(' — '))
  };
  return { result, raw };
}

export function projectTransactions(
  head: Snapshot,
  policy: Policy,
  input: Input,
  rows: Required[],
  approved: Map<string, Buffer>,
  ownership: unknown,
  schema: PostgresPlan
) {
  const config = policy.greenfield!;
  const row = rows.find((r) => r.rule === 'UOW-01' && r.check === 'transaction-participation');
  if (!row || !ownership) throw Error('Missing transaction scope or write-site inventory');
  const bound = (path: string) => {
    const bytes = approved.get(path);
    if (!bytes) throw Error('Missing approved transaction input ' + path);
    return JSON.parse(bytes.toString());
  };
  const manifestPaths = ['package.json', 'package-lock.json', ...config.workspaces.map((w) => w.manifest)];
  const manifests = Object.fromEntries(manifestPaths.map((p) => [p, approved.get(p)!.toString()]));
  const sources = Object.fromEntries(row.expected.map((p) => [p, head.read(p).toString()]));
  const probes = bound(config.transactionProbes),
    inventory = bound(config.transactions);
  if (!Array.isArray(probes.schemaFiles) || !probes.schemaFiles.length || !probes.schemaFiles.every(safePath))
    throw Error('Missing reviewed transaction fixture schemas');
  const origin = new Snapshot(input.baseCommit);
  const oldProbes = origin.json(config.transactionProbes);
  const schemas = [...new Set<string>([...probes.schemaFiles, ...oldProbes.schemaFiles])];
  const schemaTransition = {
    proofContext: { base: input.baseCommit, head: input.headCommit, schema: digest(schema.receipt) },
    expectedCatalog: schema.receipt.expected.businessSchemaSha256,
    owners: schema.qualification.ownership.owners,
    historyTables: schema.qualification.ownership.histories.map((h: { table: string }) => h.table),
    baseSchemaFiles: oldProbes.schemaFiles,
    baseGrants: oldProbes.grants,
    baseCommands: oldProbes.commands,
    expectedPrivileges: schema.candidate?.expectedPrivileges ?? []
  };
  const publicEntries = Object.fromEntries(
    Object.entries(policy.contexts).map(([name, c]) => [name, [c.publicEntry, ...(c.publicEntries ?? [])]])
  );
  const files = {
    ...manifests,
    ...sources,
    ...Object.fromEntries(
      schemas.map((p) => {
        const entry = schema.qualification.headEntries[p];
        if (
          !entry ||
          !schema.receipt.migration.inputs.some((row) => row.path === p && row.sha256 === entry.sha256)
        )
          throw Error('Transaction schema is outside the verified migration plan: ' + p);
        return [p, entry.content];
      })
    )
  };
  const raw = runWorker(
    'transactions',
    { files, sources, manifests, inventory, probes, ownership, schemaTransition, publicEntries },
    config.toolchain
  );
  const result: Result = {
    schemaVersion: 1,
    check: row.check,
    scope: row.scope,
    observedInputSha256: digest(input),
    adapter: 'greenfield-postgres@0.1.0',
    tool: 'PostgreSQL 18 + node 24',
    command: ['greenfield-toolchain', 'transactions'],
    rawExit: raw.exit,
    reporter: 'json',
    evidenceRef: '#/evidence/transactions',
    covered: raw.covered,
    unresolved: raw.gaps.map((g) => [g.location, g.reason].filter(Boolean).join(' — ')),
    findings: raw.blocking.map((b) => ({
      id: [row.rule, b.location, b.reason].join(':'),
      rule: row.rule,
      severity: 'error',
      location: b.location!,
      reason: b.reason!
    }))
  };
  return { result, raw };
}
