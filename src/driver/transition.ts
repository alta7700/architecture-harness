import { createHash } from 'node:crypto';
import { basename, matchesGlob } from 'node:path';
import { adoptionFile, canonical, inside, policyFile, safePath } from '../core/public.js';
import type { Policy } from '../core/public.js';
import { Snapshot } from './git.js';
import { ancestor, approvalEvidence, lastChange } from './obligations.js';

export const transitionFile = '.architecture/transition.json';
export const selectorFile = '.architecture/active-change';
export const hashBytes = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const hash = /^[a-f0-9]{64}$/;
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const identifier = /^[A-Za-z][A-Za-z0-9_-]*$/;

export interface TransitionIdentity {
  origin: string;
  change: string;
  manifestSha256: string;
  packageCommit: string;
  reviewCommit: string;
  decisionCommit: string;
  approvalCommit: string;
}
interface FutureFile {
  path: string;
  kind: 'binding' | 'migration';
  mode: string;
  beforeSha256: string | null;
  sha256: string;
  content: string;
  pointers?: string[];
}
export interface TransitionPlan {
  mode: 'baseline' | 'candidate';
  identity: TransitionIdentity;
  files: Map<string, Buffer>;
  migrationAdditions: { path: string; sha256: string }[];
  store: string;
  directory: string;
  ordered: string[];
  catalog: { version: 1; schemaSha256: string; businessSchemaSha256: string };
  history: unknown;
  qualification: unknown;
  expectedPrivileges: unknown;
}
function fail(message: string): never {
  throw Error('PostgreSQL transition: ' + message);
}
function earlier(before: string, after: string) {
  if (before === after) fail('Independent decisions require separate commits');
  ancestor(before, after);
}
function regular(path: string) {
  return (
    safePath(path) && !path.split('/').some((part) => part.startsWith('.') && part !== '.architecture')
  );
}
function bytes(at: Snapshot, path: string) {
  if (at.entries.get(path)?.mode !== '100644') fail('Expected regular data file at ' + path);
  return at.read(path);
}
function equal(left: unknown, right: unknown) {
  return canonical(left) === canonical(right);
}
function unchanged(a: Snapshot, b: Snapshot, path: string) {
  return equal(a.entries.get(path) ?? null, b.entries.get(path) ?? null);
}
function sameTreeUnder(a: Snapshot, b: Snapshot, root: string) {
  for (const path of new Set([...a.entries.keys(), ...b.entries.keys()])) {
    if (inside(path, root) && !unchanged(a, b, path)) fail('Authority bytes or mode changed at ' + path);
  }
}
function protectedInput(path: string, patterns: string[]) {
  const name = basename(path);
  return (
    [
      'package.json',
      'package-lock.json',
      'npm-shrinkwrap.json',
      'nx.json',
      'project.json',
      '.gitignore',
      '.gitattributes',
      '.gitmodules',
      '.npmrc',
      '.nxignore',
      '.yarnrc.yml',
      '.pnp.cjs',
      'pnpm-workspace.yaml'
    ].includes(name) ||
    /^tsconfig.*\.json$/.test(name) ||
    /^\.env(?:$|\.)/.test(name) ||
    /^[\w.-]+\.config\.[cm]?[jt]s$/.test(name) ||
    ['.architecture', '.nx', '.github'].some((root) => inside(path, root)) ||
    patterns.some((pattern) => matchesGlob(path, pattern))
  );
}
function requireRecord(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected an object in a binding');
}
export function changedPointers(before: unknown, after: unknown, root = ''): string[] {
  if (equal(before, after)) return [];
  if (
    !before ||
    !after ||
    typeof before !== 'object' ||
    typeof after !== 'object' ||
    Array.isArray(before) !== Array.isArray(after)
  )
    return [root];
  const a = before as Record<string, unknown>,
    b = after as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().flatMap((key) => {
    const pointer = root + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
    return !Object.hasOwn(a, key) || !Object.hasOwn(b, key)
      ? [pointer]
      : changedPointers(a[key], b[key], pointer);
  });
}
function appendOnly(before: unknown, after: unknown): unknown[] {
  if (!Array.isArray(before) || !Array.isArray(after) || !equal(after.slice(0, before.length), before))
    fail('Existing ordered inventory changed');
  return after.slice(before.length);
}
function onlyNewKeys(before: unknown, after: unknown) {
  requireRecord(before);
  requireRecord(after);
  for (const [k, v] of Object.entries(before)) {
    if (!Object.hasOwn(after, k) || !equal(v, after[k])) fail('Existing binding changed: ' + k);
  }
  return Object.keys(after).filter((k) => !Object.hasOwn(before, k));
}
function permittedKeys(before: Record<string, unknown>, after: Record<string, unknown>, fields: string[]) {
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (!equal(before[name], after[name]) && !fields.includes(name))
      fail('Field outside additive scope: ' + name);
}
function preserveCatalog(before: unknown, after: unknown) {
  requireRecord(before);
  requireRecord(after);
  for (const [key, values] of Object.entries(before)) {
    const proposed = after[key];
    if (Array.isArray(values) && Array.isArray(proposed)) {
      if (values.some((row) => !proposed.some((other) => equal(row, other))))
        fail('Existing catalog changed: ' + key);
    } else if (!equal(values, proposed)) fail('Existing catalog changed: ' + key);
  }
}
export function commandReferences(
  command: any,
  policy: Policy,
  owners: Record<string, string[]>,
  probes: any,
  store: string
) {
  const key = command.owner + '.' + command.operation;
  const context = policy.contexts[command.owner];
  if (
    !context ||
    context.role !== 'business' ||
    command.store !== store ||
    typeof command.operation !== 'string' ||
    !identifier.test(command.operation) ||
    !Object.hasOwn(probes.commands, key)
  )
    fail('Unresolved command owner, operation, store or probe: ' + key);
  const source = (selector: string) => {
    const [path, name, ...extra] = (typeof selector === 'string' ? selector : '').split('#');
    if (
      !safePath(path) ||
      !/^[A-Za-z_$][\w$]*$/.test(name ?? '') ||
      extra.length ||
      !Object.values(policy.contexts).some((ctx) => inside(path, ctx.root))
    )
      fail('Unbound source declaration: ' + selector);
    return path;
  };
  for (const field of ['entry', 'useCase', 'adapter', 'transactions']) source(command[field]);
  const actors = command.participants ?? [command];
  if (
    !Array.isArray(actors) ||
    !actors.some((p) => p.owner === command.owner && p.access !== 'read') ||
    !Array.isArray(command.preconditions) ||
    command.preconditions.some((table: string) => !Object.hasOwn(owners, table))
  )
    fail('Unresolved participant or mutable precondition: ' + key);
  if (
    command.participants &&
    (actors.length < 2 ||
      new Set(actors.map((p) => p.owner)).size !== actors.length ||
      new Set(actors.map((p) => p.operation)).size !== actors.length)
  )
    fail('Expected distinct participant owners and operations: ' + key);
  for (const actor of actors) {
    const ctx = policy.contexts[actor.owner];
    const reader = actor.access === 'read';
    const tables = reader ? actor.reads : actor.writes;
    if (
      !ctx ||
      ctx.role !== 'business' ||
      !inside(source(actor.repository), ctx.root) ||
      (actor.access !== undefined && !['read', 'write'].includes(actor.access)) ||
      (reader && (!command.participants || actor.writes?.length || actor.owner === command.owner)) ||
      !Array.isArray(tables) ||
      !tables.length ||
      new Set(tables).size !== tables.length ||
      tables.some(
        (table: string) =>
          !equal(owners[table], [actor.owner]) || (reader && !command.preconditions.includes(table))
      )
    )
      fail('Unresolved participant owner or access for ' + key);
    if (command.participants && source(actor.entry) !== ctx.publicEntry)
      fail('Participant operation must be public: ' + actor.owner);
  }
  if (command.participants) {
    const recipe = probes.commands[key].shared;
    if (
      !recipe ||
      !equal([...command.preconditions].sort(), Object.keys(recipe.conflicts ?? {}).sort()) ||
      !['read committed', 'repeatable read', 'serializable'].includes(command.isolation)
    )
      fail('Unresolved shared recipe, isolation or precondition: ' + key);
    const siteIn = (site: unknown, actor: any) =>
      typeof site === 'string' &&
      site.slice(0, site.lastIndexOf(':')) === source(actor.repository) &&
      /:[1-9][0-9]*$/.test(site);
    if (Object.hasOwn(recipe, 'parentLock')) {
      const lock = recipe.parentLock;
      const writer = actors.find((p) => p.owner === command.owner && p.operation === lock?.operation);
      if (!writer || !siteIn(lock?.site, writer) || recipe.persistedReceipt ||
          !(actors.some((p) => p.access === 'read') || recipe.recovery?.claim) ||
          !equal(owners[lock.table], [writer.owner]) || writer.writes?.includes(lock.table))
        fail('Unresolved version 2 parent lock or owning writer: ' + key);
    }
    for (const actor of actors.filter((p) => p.access === 'read')) {
      for (const table of actor.reads) {
        const conflict = recipe.conflicts[table];
        if (
          conflict.owner !== actor.owner ||
          conflict.operation !== actor.operation ||
          !siteIn(conflict.site, actor)
        )
          fail('Unbound read precondition: ' + table);
      }
    }
    const recovery = recipe.recovery;
    if (recipe.persistedReceipt !== undefined) {
      const receipt = recipe.persistedReceipt;
      const owner = actors.find((p) => p.owner === command.owner && p.writes?.includes(receipt?.table));
      if (!recovery?.claim || !owner || !siteIn(receipt?.allocation?.site, owner) ||
          typeof receipt.allocation.sql !== 'string' || !['identity', 'sha256-utf8-hex'].includes(receipt.keyEncoding ?? 'identity') ||
          !['number', 'createdAt', 'status', 'amount', 'reference'].every((k) =>
            typeof receipt[k] === 'string' && /^[a-z_][a-z0-9_]*$/.test(receipt[k])) ||
          !recovery.terminalColumns?.includes(receipt.reference))
        fail('Unbound persisted order receipt: ' + key);
    }
    if (recovery?.claim !== undefined) {
      const claim = recovery.claim;
      const actor = actors.find((p) => p.owner === claim?.owner && p.writes?.includes(recovery.table));
      if (
        !actor ||
        !Array.isArray(recovery.terminalColumns) ||
        !recovery.terminalColumns.length ||
        recovery.terminalColumns.some(
          (c: unknown) => typeof c !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(c) || c === claim.keyColumn
        ) ||
        command.isolation !== 'read committed' ||
        !siteIn(claim.site, actor) ||
        !siteIn(claim.lookupSite, actor) ||
        typeof claim.sql !== 'string' ||
        !/^[a-z_][a-z0-9_]*$/.test(claim.keyColumn ?? '') ||
        ![claim.parameterIndex, recovery.argumentIndex, recovery.parameterIndex].every(
          (v) => Number.isSafeInteger(v) && v >= 0
        )
      )
        fail('Unbound shared attempt claim: ' + key);
    }
  } else {
    if (Object.hasOwn(probes.commands[key].shared ?? {}, 'parentLock'))
      fail('A parent lock requires a scoped shared command: ' + key);
    source(command.port);
    source(command.unitOfWork);
  }
}
function projection(
  base: Snapshot,
  files: Map<string, Buffer>,
  migrations: Map<string, string>,
  manifest: any
) {
  const prior: Policy = base.json(policyFile);
  const config = prior.greenfield;
  if (!config) fail('Adopt a greenfield profile before authorizing a schema transition');
  const read = (file: string) => JSON.parse((files.get(file) ?? base.read(file)).toString());
  const current: Policy = read(policyFile);
  const contextNames = onlyNewKeys(prior.contexts, current.contexts);
  const newContext = (name: string) => contextNames.includes(name);
  if (!equal(prior.roots, current.roots) || !equal(prior.greenfield, current.greenfield))
    fail('Production workspaces and protected tool inputs require separate adoption');
  const roots = contextNames.map((name) => current.contexts[name].root);
  for (const name of contextNames) {
    const ctx = current.contexts[name];
    if (
      !identifier.test(name) ||
      !safePath(ctx.root) ||
      !inside(ctx.publicEntry, ctx.root) ||
      !prior.roots.some((root) => inside(ctx.root, root)) ||
      Object.values(prior.contexts).some(
        (other) => inside(ctx.root, other.root) || inside(other.root, ctx.root)
      ) ||
      roots.filter((root) => inside(root, ctx.root) || inside(ctx.root, root)).length !== 1
    )
      fail('Ambiguous new context ' + name);
  }
  const inNew = (p: string) => roots.some((root) => inside(p, root));
  permittedKeys(base.json(policyFile), current as unknown as Record<string, unknown>, [
    'contexts',
    'budgets',
    'permittedContextEdges',
    'layers'
  ]);
  for (const value of appendOnly(prior.budgets, current.budgets)) {
    const budget = value as Policy['budgets'][number];
    if (!inNew(budget.scope)) fail('A new budget must belong to a new context');
  }
  for (const edge of appendOnly(prior.permittedContextEdges, current.permittedContextEdges))
    if (!Array.isArray(edge) || edge.length !== 2 || !edge.some(newContext))
      fail('Existing edge policy changed');
  if (!equal(Object.keys(prior.layers).sort(), Object.keys(current.layers).sort()))
    fail('Layer inventory changed');
  for (const [name, layer] of Object.entries(prior.layers)) {
    const next = current.layers[name];
    if (
      !equal(layer.permits, next.permits) ||
      appendOnly(layer.roots, next.roots).some((p) => typeof p !== 'string' || !inNew(p))
    )
      fail('Existing layer policy changed: ' + name);
  }
  const ownership = read(config.ownership),
    oldOwn = base.json(config.ownership);
  permittedKeys(oldOwn, ownership, [
    'owners',
    'contexts',
    'schema',
    'histories',
    'requiredPaths',
    'migrations',
    'databaseSchema'
  ]);
  for (const name of onlyNewKeys(oldOwn.contexts, ownership.contexts))
    if (ownership.contexts[name] !== current.contexts[name]?.root || !newContext(name))
      fail('Unresolved new owner ' + name);
  for (const table of onlyNewKeys(oldOwn.owners, ownership.owners)) {
    const owners = ownership.owners[table];
    if (!Array.isArray(owners) || owners.length !== 1 || !Object.hasOwn(ownership.contexts, owners[0]))
      fail('Expected one data owner for ' + table);
  }
  for (const name of contextNames) {
    if (
      current.contexts[name].role === 'business' &&
      ownership.contexts[name] !== current.contexts[name].root
    )
      fail('Missing ownership inventory for ' + name);
  }
  const newHashes = onlyNewKeys(oldOwn.migrations, ownership.migrations);
  if (
    newHashes.length !== migrations.size ||
    newHashes.some((p) => ownership.migrations[p] !== migrations.get(p))
  )
    fail('Ownership migration hashes differ from approved SQL files');
  appendOnly(oldOwn.requiredPaths, ownership.requiredPaths);
  preserveCatalog(oldOwn.schema, ownership.schema);
  if (!equal(ownership.databaseSchema, manifest.catalog))
    fail('Projected database schema differs from approved catalog');
  if (!Array.isArray(ownership.histories) || oldOwn.histories.length !== ownership.histories.length)
    fail('Unsupported migration journal change');
  for (const [i, old] of oldOwn.histories.entries()) {
    const next = ownership.histories[i];
    if (!equal(old.columns, next.columns) || old.table !== next.table)
      fail('Migration journal binding changed');
    if (!Array.isArray(next.rows)) fail('Missing migration journal rows');
    // The catalog sorts by the bound columns, so a newer name like "10" can precede "2".
    const retained = new Set(old.rows.map(canonical));
    const rows = next.rows.map(canonical);
    if (
      new Set(rows).size !== rows.length ||
      !equal(
        rows.filter((row: string) => retained.has(row)),
        old.rows.map(canonical)
      )
    )
      fail('Existing migration journal rows changed');
  }
  for (const path of files.keys()) {
    if (path === policyFile || path === config.ownership || migrations.has(path)) continue;
    const prev = base.json(path),
      next = read(path);
    if (path === config.transactions) {
      permittedKeys(prev, next, ['commands']);
      const added = appendOnly(prev.commands, next.commands);
      const ids = next.commands.map(
        (command: { owner: string; operation: string }) => command.owner + '.' + command.operation
      );
      if (new Set(ids).size !== ids.length) fail('Duplicate transactional command');
      for (const command of added)
        commandReferences(
          command,
          current,
          ownership.owners,
          read(config.transactionProbes),
          manifest.store
        );
    } else if (path === config.transactionProbes) {
      permittedKeys(prev, next, ['schemaFiles', 'grants', 'commands', 'schemaTransition']);
      for (const p of appendOnly(prev.schemaFiles, next.schemaFiles))
        if (typeof p !== 'string' || !migrations.has(p)) fail('Unapproved transaction fixture SQL');
      if (next.grants !== prev.grants && !manifest.expectedPrivileges)
        fail('Missing reviewed privilege delta');
      for (const [key, recipe] of Object.entries(prev.commands)) {
        const updated = next.commands[key];
        if (!updated) fail('Original command probe removed: ' + key);
        permittedKeys(recipe as Record<string, unknown>, updated, ['reset']);
      }
    } else if (path === config.contracts) {
      permittedKeys(prev, next, ['operations']);
      for (const [key, operations] of Object.entries(prev.operations))
        appendOnly(operations, next.operations[key]);
    } else if (path === '.architecture/nx-tasks.json') {
      permittedKeys(prev, next, ['affectedPaths', 'requiredFiles', 'protectedInputs', 'targets']);
      for (const key of ['affectedPaths', 'targets', 'protectedInputs']) appendOnly(prev[key], next[key]);
      for (const [key, paths] of Object.entries(prev.requiredFiles))
        appendOnly(paths, next.requiredFiles[key]);
    } else if (path === 'project.json') {
      permittedKeys(prev, next, ['targets']);
      onlyNewKeys(prev.targets, next.targets);
    } else if (path === 'nx.json') {
      permittedKeys(prev, next, ['namedInputs']);
      for (const [key, inputs] of Object.entries(prev.namedInputs)) {
        const added = appendOnly(inputs, next.namedInputs[key]);
        if (added.some((p) => typeof p !== 'string' || p.startsWith('!')))
          fail('Existing Nx scope may only expand');
      }
    } else fail('File outside transition binding scope: ' + path);
  }
  return contextNames;
}

export function planTransition(
  base: Snapshot,
  head: Snapshot,
  change: string | null
): TransitionPlan | null {
  if (!unchanged(base, head, transitionFile)) fail('Activation record differs from trusted base');
  if (!base.entries.has(transitionFile)) return null;
  const decision = JSON.parse(bytes(base, transitionFile).toString());
  if (
    decision.version !== 1 ||
    !slug.test(decision.change) ||
    typeof decision.maintainer !== 'string' ||
    !decision.maintainer.trim() ||
    !(change === decision.change || (base.commit === head.commit && change === null))
  )
    fail('Invalid or unselected transition decision');
  const selector = bytes(base, selectorFile).toString();
  if (
    selector !== decision.change + '\n' ||
    !unchanged(base, head, selectorFile) ||
    !unchanged(base, head, adoptionFile)
  )
    fail('Selector or adoption differs from accepted base');
  ancestor(base.commit, head.commit);
  const adoption = base.json(adoptionFile);
  if (decision.origin !== adoption.origin) fail('Transition belongs to a different adopted origin');
  if (adoption.schemaTransition?.manifestSha256 === decision.manifestSha256)
    fail('Transition already consumed');
  const origin = new Snapshot(adoption.origin);
  const checkpoint = new Snapshot(decision.approvalCommit);
  const proposal = new Snapshot(decision.packageCommit),
    review = new Snapshot(decision.reviewCommit);
  const activation = lastChange(base, transitionFile);
  earlier(origin.commit, checkpoint.commit);
  earlier(checkpoint.commit, proposal.commit);
  earlier(proposal.commit, review.commit);
  earlier(review.commit, activation.commit);
  const root = 'architecture/transitions/' + decision.change;
  const manifestPath = root + '/manifest.json',
    reviewPath = root + '/review.json';
  if (!unchanged(proposal, base, manifestPath) || !unchanged(review, base, reviewPath))
    fail('Reviewed package or review changed before activation');
  sameTreeUnder(base, head, 'architecture/transitions');
  for (const path of base.entries.keys()) {
    if (inside(path, 'architecture/decisions/' + decision.change) && !unchanged(base, head, path))
      fail('Authority bytes or mode changed at ' + path);
  }
  const proposalBytes = bytes(proposal, manifestPath);
  const reviewBytes = bytes(review, reviewPath);
  const manifest = JSON.parse(proposalBytes.toString()),
    verdict = JSON.parse(reviewBytes.toString());
  if (
    hashBytes(proposalBytes) !== decision.manifestSha256 ||
    hashBytes(reviewBytes) !== decision.reviewSha256 ||
    verdict.manifestSha256 !== decision.manifestSha256 ||
    verdict.packageCommit !== proposal.commit ||
    typeof verdict.reviewer !== 'string' ||
    !verdict.reviewer.trim() ||
    verdict.reviewer === decision.maintainer ||
    verdict.decision !== 'approved'
  )
    fail('Missing independent review of the exact transition bytes');
  const policy: Policy = base.json(policyFile);
  const approvalPath = 'architecture/decisions/' + decision.change + '/approval.json';
  const approval = approvalEvidence(base, head, decision.change, policy.roots);
  if (
    approval.blockers.length ||
    approval.gaps.length ||
    approval.checkpoint !== checkpoint.commit ||
    !equal(checkpoint.json(approvalPath).obligations, decision.obligations)
  )
    fail('Invalid feature approval for transition: ' + [...approval.blockers, ...approval.gaps].join(', '));
  if (
    manifest.version !== 1 ||
    manifest.change !== decision.change ||
    manifest.origin !== origin.commit ||
    manifest.approvalCommit !== checkpoint.commit ||
    typeof manifest.store !== 'string' ||
    !manifest.store.trim() ||
    !regular(manifest.directory) ||
    ['architecture', 'openspec', '.architecture', '.github'].some((p) => inside(manifest.directory, p)) ||
    !Array.isArray(manifest.files) ||
    !manifest.files.length ||
    !Array.isArray(manifest.history) ||
    !manifest.catalog ||
    manifest.catalog.version !== 1 ||
    !hash.test(manifest.catalog.schemaSha256) ||
    !hash.test(manifest.catalog.businessSchemaSha256) ||
    !Array.isArray(manifest.ordered) ||
    !Array.isArray(manifest.qualification?.seeds) ||
    !manifest.qualification.seeds.length ||
    !Array.isArray(manifest.expectedPrivileges)
  )
    fail('Incomplete reviewed manifest');
  const stores = base.json('.architecture/migrations.json');
  const db = stores.bindings?.[manifest.store];
  if (
    !db ||
    !stores.stores?.some(
      (s: { id: string; engine: string }) => s.id === manifest.store && s.engine === 'postgresql'
    ) ||
    db.tool !== 'node-pg-migrate' ||
    db.version !== '9.0.0' ||
    !inside(db.source, manifest.directory)
  )
    fail('Store, migrator or directory differs from adopted migration binding');
  const baseline = base.commit === head.commit;
  const files = new Map<string, Buffer>(),
    migrations = new Map<string, string>();
  const jsonFiles = new Set([
    policyFile,
    policy.greenfield?.ownership,
    policy.greenfield?.transactions,
    policy.greenfield?.transactionProbes,
    policy.greenfield?.contracts,
    '.architecture/nx-tasks.json',
    'nx.json',
    'project.json'
  ]);
  for (const [index, picked] of (manifest.files as FutureFile[]).entries()) {
    if (
      !picked ||
      !regular(picked.path) ||
      !['binding', 'migration'].includes(picked.kind) ||
      picked.mode !== '100644' ||
      typeof picked.content !== 'string' ||
      files.has(picked.path)
    )
      fail('Invalid or duplicate transition file at index ' + index);
    const path = picked.path,
      future = Buffer.from(picked.content);
    const existing = base.entries.get(path);
    if (
      !unchanged(base, origin, path) ||
      (existing ? hashBytes(bytes(base, path)) : null) !== picked.beforeSha256 ||
      hashBytes(future) !== picked.sha256 ||
      picked.beforeSha256 === picked.sha256
    )
      fail('Base or proposed bytes differ from the approved change: ' + path);
    if (picked.kind === 'binding') {
      if (
        !jsonFiles.has(path) ||
        !existing ||
        !Array.isArray(picked.pointers) ||
        !equal(
          changedPointers(base.json(path), JSON.parse(picked.content)).sort(),
          [...picked.pointers].sort()
        )
      )
        fail('JSON binding or changed pointers differ: ' + path);
      if (
        adoption.deltas.some(
          (delta: { change: string; file: string; pointer: string }) =>
            delta.change === decision.change &&
            delta.file === path &&
            picked.pointers!.some(
              (pointer) =>
                pointer === delta.pointer ||
                pointer.startsWith(delta.pointer + '/') ||
                delta.pointer.startsWith(pointer + '/')
            )
        )
      )
        fail('Overlapping approvals for ' + path);
    } else {
      if (
        existing ||
        !inside(path, manifest.directory) ||
        !path.endsWith('.sql') ||
        picked.pointers !== undefined
      )
        fail('Expected a new versioned SQL migration: ' + path);
      migrations.set(path, picked.sha256);
    }
    if (!baseline && !bytes(head, path).equals(future))
      fail('Submitted bytes differ from approved file ' + path);
    files.set(path, future);
  }
  if (
    !migrations.size ||
    !manifest.ordered.every(
      (p: unknown) =>
        typeof p === 'string' &&
        regular(p) &&
        inside(p, manifest.directory) &&
        (base.entries.has(p) || migrations.has(p))
    ) ||
    new Set(manifest.ordered).size !== manifest.ordered.length ||
    !equal(
      manifest.ordered.filter((p: string) => migrations.has(p)),
      [...migrations.keys()]
    )
  )
    fail('Incomplete or ambiguous migration order');
  if (!baseline) {
    const patterns = base.json('.architecture/nx-tasks.json').protectedInputs;
    if (!Array.isArray(patterns) || !patterns.every((pattern) => typeof pattern === 'string'))
      fail('Missing protected Nx inputs');
    for (const path of new Set([...base.entries.keys(), ...head.entries.keys()])) {
      if (unchanged(base, head, path) || files.has(path)) continue;
      if (
        inside(path, manifest.directory) ||
        protectedInput(path, patterns) ||
        policy.greenfield?.protectedInputs.includes(path)
      )
        fail('Unlisted protected input changed: ' + path);
    }
  }
  const names = projection(base, files, migrations, manifest);
  if (!policy.greenfield) fail('Missing greenfield profile');
  const projected = (path: string) => JSON.parse((files.get(path) ?? base.read(path)).toString());
  if (!equal(manifest.history, projected(policy.greenfield.ownership).histories))
    fail('Approved journal differs from projected ownership history');
  if (!baseline) {
    const projectedPolicy = projected(policyFile) as Policy;
    for (const name of names) {
      const ctx = projectedPolicy.contexts[name];
      if (!head.entries.has(ctx.publicEntry) || !head.entries.get(ctx.publicEntry)?.mode.startsWith('100'))
        fail('Missing implementation of public entry for ' + name);
    }
  }
  return {
    mode: baseline ? 'baseline' : 'candidate',
    identity: {
      origin: origin.commit,
      change: decision.change,
      manifestSha256: decision.manifestSha256,
      packageCommit: proposal.commit,
      reviewCommit: review.commit,
      decisionCommit: activation.commit,
      approvalCommit: checkpoint.commit
    },
    files,
    migrationAdditions: [...migrations].map(([path, sha256]) => ({ path, sha256 })),
    store: manifest.store,
    directory: manifest.directory,
    ordered: manifest.ordered,
    catalog: manifest.catalog,
    history: manifest.history,
    qualification: manifest.qualification,
    expectedPrivileges: manifest.expectedPrivileges
  };
}

// A consumed manifest supplies the adopted catalog for future checks. It grants no candidate edits.
export function adoptedTransition(base: Snapshot): TransitionPlan | null {
  const adoption = base.json(adoptionFile),
    marker = adoption.schemaTransition;
  if (!marker) return null;
  const archived = new Snapshot(marker.archived),
    authority = new Snapshot(marker.decisionCommit);
  ancestor(archived.commit, base.commit);
  ancestor(archived.commit, adoption.origin);
  const plan = planTransition(authority, archived, marker.change);
  if (
    !plan ||
    plan.identity.manifestSha256 !== marker.manifestSha256 ||
    plan.identity.packageCommit !== marker.packageCommit
  )
    fail('Consumed schema does not resolve its authorized catalog');
  return { ...plan, mode: 'baseline' };
}
