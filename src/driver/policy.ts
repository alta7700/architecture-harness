import { readFileSync } from 'node:fs';
import {
  adoptionFile,
  digest,
  isGreenfield,
  storefrontProfile,
  inside,
  policyFile,
  profile,
  protectedFiles,
  safePath
} from '../core/public.js';
import type { Budget, Finding, Policy } from '../core/public.js';
import { navigationContract } from './navigation-contract.js';
import { git, Snapshot } from './git.js';
import { changedPointers, planTransition } from './transition.js';

interface Approval {
  id: string;
  reviewer: string;
  maintainer: string;
}
interface Delta extends Approval {
  change: string;
  file: string;
  pointer: string;
  before: string;
  after: string;
}
interface Exception extends Approval {
  change: string;
  rule: string;
  scope: string;
  metric: string;
  binding: string;
  duration: string;
  reason: string;
}
interface Adoption extends Approval {
  origin: string;
  deltas: Delta[];
  exceptions: Exception[];
  hard: { id: string; binding: string }[];
}
function approved(a: Approval) {
  return (
    a &&
    [a.id, a.reviewer, a.maintainer].every((x) => typeof x === 'string' && x.trim()) &&
    a.reviewer !== a.maintainer
  );
}
function validate(p: Policy, adoption: Adoption) {
  if (
    p.schemaVersion !== 1 ||
    (p.profile !== profile && !isGreenfield(p.profile)) ||
    !p.roots.length ||
    !p.roots.every(safePath)
  )
    throw Error('Unsupported profile or production roots');
  const contexts = Object.entries(p.contexts);
  if (
    !contexts.length ||
    contexts.some(
      ([, c]) =>
        !safePath(c.root) ||
        !safePath(c.publicEntry) ||
        !inside(c.publicEntry, c.root) ||
        (isGreenfield(p.profile) &&
          c.publicEntries !== undefined &&
          (c.role !== 'component' ||
            !Array.isArray(c.publicEntries) ||
            !c.publicEntries.every((f) => safePath(f) && inside(f, c.root)))) ||
        !['component', 'entry', 'assembly', 'business'].includes(c.role)
    )
  )
    throw Error('Invalid context bindings');
  for (const [a, b] of p.permittedContextEdges)
    if (!p.contexts[a] || !p.contexts[b]) throw Error('Unknown permitted context');
  for (const layer of Object.values(p.layers))
    if (!layer.roots.every(safePath) || !layer.permits.every((name) => Object.hasOwn(p.layers, name)))
      throw Error('Invalid layer binding');
  for (const [rule, checks] of Object.entries(p.required))
    if (!rule || !Array.isArray(checks) || !checks.length || checks.some((c) => typeof c !== 'string'))
      throw Error('Invalid required capabilities');
  if (
    !p.required['DEP-01']?.includes('module-graph') ||
    !p.required['BUD-01']?.includes('module-budgets') ||
    !p.budgets.length
  )
    throw Error('Incomplete graph/budget binding');
  const keys = new Set<string>();
  for (const b of p.budgets) {
    const key = b.scope + '/' + b.metric;
    if (
      keys.has(key) ||
      !safePath(b.scope) ||
      !['distinct-imported-contexts', 'max-function-cyclomatic-complexity'].includes(b.metric) ||
      !Number.isSafeInteger(b.threshold) ||
      b.threshold < 0 ||
      !['warning', 'error'].includes(b.severity)
    )
      throw Error('Invalid budget: ' + key);
    keys.add(key);
    if (b.severity === 'error' && !adoption.hard.some((h) => h.id === b.decision && h.binding === digest(b)))
      throw Error('Missing hard-budget approval: ' + key);
  }
}
export function resolvePolicy(
  base: Snapshot,
  head: Snapshot,
  change: string | null,
  findings: Finding[],
  problems: string[]
) {
  const adoption: Adoption = base.json(adoptionFile);
  if (!approved(adoption)) throw Error('Missing independent review or maintainer adoption at base');
  const origin = new Snapshot(adoption.origin);
  git('merge-base', '--is-ancestor', origin.commit, base.commit);
  const amendments = (file: string) =>
    findings.push({
      id: 'GOV-01:' + file,
      rule: 'GOV-01',
      severity: 'error',
      location: file,
      reason: 'Input amendment lacks a matching base decision'
    });
  if (base.entries.get(adoptionFile)?.oid !== head.entries.get(adoptionFile)?.oid) amendments(adoptionFile);
  const transition = planTransition(base, head, change);
  const overrides = new Map<string, Buffer>();
  const originPolicy: Policy = origin.json(policyFile);
  const lockFile = originPolicy.runnerLock;
  if (!['npm-shrinkwrap.json', '.architecture/runner-shrinkwrap.json'].includes(lockFile))
    throw Error('Unsupported adopted runner lock');
  const protectedInputs = isGreenfield(originPolicy.profile)
    ? greenfieldInputs(originPolicy)
    : protectedFiles;
  for (const file of new Set([...protectedInputs, lockFile])) {
    const old = base.read(file);
    if (base.entries.get(file)?.oid !== origin.entries.get(file)?.oid)
      throw Error('Base does not match adopted origin for ' + file);
    overrides.set(file, old);
    if (base.entries.get(file)?.oid === head.entries.get(file)?.oid) continue;
    if (transition?.mode === 'candidate') {
      const expected = transition.files.get(file);
      if (!expected) throw Error('Transition omits protected input ' + file);
      overrides.set(file, expected);
      continue;
    }
    let allowed = false;
    try {
      const proposed = head.read(file),
        before = JSON.parse(old.toString()),
        after = JSON.parse(proposed.toString());
      const paths = changedPointers(before, after);
      allowed =
        !!change &&
        paths.length > 0 &&
        paths.every((pointer) =>
          adoption.deltas.some(
            (d) =>
              approved(d) &&
              d.change === change &&
              d.file === file &&
              d.pointer === pointer &&
              d.before === digest(before) &&
              d.after === digest(after)
          )
        );
      if (allowed) overrides.set(file, proposed);
    } catch {
      /* Deleted, nonregular or malformed inputs cannot authorize a change. */
    }
    if (!allowed) amendments(file);
  }
  if (transition?.mode === 'candidate') {
    for (const [file, value] of transition.files) {
      // SQL is checked by migration inventory, not by JSON policy hashing.
      if (!transition.migrationAdditions.some((entry) => entry.path === file)) overrides.set(file, value);
    }
  }
  const lock = overrides.get(lockFile)!;
  const installed = readFileSync(new URL('../../npm-shrinkwrap.json', import.meta.url));
  if (!installed.equals(lock)) problems.push('Installed runner lock differs from the effective lock');
  const policy: Policy = JSON.parse(overrides.get(policyFile)!.toString());
  if (policy.runnerLock !== lockFile)
    throw Error('A different runner lock requires adoption of a new origin');
  validate(policy, adoption);
  if (transition?.mode === 'baseline' && transition.files.has(policyFile)) {
    const future: Policy = JSON.parse(transition.files.get(policyFile)!.toString());
    validate(future, adoption);
    greenfieldInputs(future);
  }
  if (isGreenfield(policy.profile)) {
    for (const p of greenfieldInputs(policy))
      if (!overrides.has(p)) throw Error('New greenfield input needs scoped adoption: ' + p);
  }
  return {
    policy,
    transition,
    overrides,
    policyHash: digest(
      Object.fromEntries(
        [...overrides].map(([p, v]) => [
          p,
          policy.profile === storefrontProfile && !p.endsWith('.json')
            ? digest(v.toString('base64'))
            : digest(JSON.parse(v.toString()))
        ])
      )
    ),
    lockBlob: lock.equals(base.read(lockFile))
      ? base.entries.get(lockFile)!.oid
      : head.entries.get(lockFile)!.oid,
    exception: (b: Budget) =>
      adoption.exceptions.find(
        (e) =>
          approved(e) &&
          change &&
          e.change === change &&
          e.rule === 'BUD-01' &&
          e.scope === b.scope &&
          e.metric === b.metric &&
          e.binding === digest(b) &&
          e.duration === 'one-change' &&
          !!e.reason
      )?.id,
    adoption: {
      id: adoption.id,
      origin: origin.commit,
      reviewer: adoption.reviewer,
      maintainer: adoption.maintainer
    }
  };
}

function validWorkspaceRoles(profileId: string, workspaces: NonNullable<Policy['greenfield']>['workspaces']) {
  const roles = workspaces
    .map((w) => w.role)
    .sort()
    .join(',');
  return profileId === storefrontProfile
    ? roles === 'astro,backend' || roles === 'astro,backend,react'
    : roles === 'backend,react';
}

function greenfieldInputs(policy: Policy): string[] {
  const config = policy.greenfield;
  if (
    !config ||
    !Array.isArray(config.workspaces) ||
    !validWorkspaceRoles(policy.profile, config.workspaces) ||
    !config.workspaces.every((w) => policy.roots.includes(w.root)) ||
    !Array.isArray(config.protectedInputs) ||
    !config.protectedInputs.length ||
    ![config.toolchain?.contentSha256, config.toolchain?.lockSha256].every((v) => /^[a-f0-9]{64}$/.test(v))
  )
    throw Error('Incomplete greenfield workspace, input or toolchain binding');
  if (
    policy.profile === storefrontProfile &&
    (!config.generatedRoot ||
      !safePath(config.generatedRoot) ||
      !inside(config.generatedRoot, config.workspaces.find((w) => w.role === 'astro')!.root))
  )
    throw Error('Bind a dedicated generated SDK directory inside the storefront');
  if (Boolean(navigationContract(policy)) !== Boolean(policy.required['EVD-01']?.includes('react-admin-navigation')))
    throw Error('Bind both the navigation contract and its required verification scope');
  const mandatory = {
    'OWN-01': 'postgres-write-ownership',
    'EVD-01': 'public-contracts',
    'UOW-01': 'transaction-participation',
    'APR-01': 'lifecycle'
  };
  if (!Object.entries(mandatory).every(([rule, name]) => policy.required[rule]?.includes(name)))
    throw Error('Missing mandatory greenfield verification scope');
  if (
    !Array.isArray(config.assets) ||
    !config.assets.every(
      (p) =>
        safePath(p) &&
        (p.endsWith('.css') ||
          (policy.profile === storefrontProfile && /\.(?:png|webp|jpe?g|avif|svg)$/.test(p)))
    )
  )
    throw Error('Invalid static workspace assets');
  const paths = [
    policyFile,
    '.architecture/runner.json',
    'package.json',
    'package-lock.json',
    config.ownership,
    config.contracts,
    config.transactions,
    config.transactionProbes,
    ...config.protectedInputs,
    ...config.workspaces.flatMap((w) => [w.manifest, w.config])
  ];
  if (!paths.every(safePath)) throw Error('Invalid greenfield input path');
  return paths;
}
