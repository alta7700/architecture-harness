#!/usr/bin/env node
import { projectNavigation } from './react-navigation.js';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, realpathSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finish, isGreenfield, requirements } from '../core/public.js';
import type { Finding, Input, Required, Result } from '../core/public.js';
import { analyze } from '../profile/public.js';
import { Snapshot } from './git.js';
import { verifyInstallation } from './installation.js';
import { resolvePolicy } from './policy.js';
import { postgresPlan, observePostgres, postgresCommand, qualifyPostgres } from './postgres.js';
import { adoptCommand } from './adopt.js';
import { onboard } from './onboard.js';
import { approvalEvidence, changeDirectory } from './obligations.js';
import { lifecycleResult, reviewEvidence } from './lifecycle.js';
import {
  greenfieldToolchain,
  projectContracts,
  projectOwnership,
  projectTransactions
} from './greenfield.js';

if (process.argv[2] === 'onboard') onboard(process.argv.slice(3));
else if (process.argv[2] === 'schema') await postgresCommand(process.argv.slice(3));
else if (process.argv[2] === 'adopt') await adoptCommand(process.argv.slice(3));
else await check();

async function check() {
  const exceptions = new Map<string, string>();
  const problems: string[] = [],
    policyFindings: Finding[] = [];
  let change: string | null = null,
    input: Input | null = null,
    required: Required[] = [],
    results: Result[] = [];
  let evidence: Record<string, unknown> = {},
    scratch: string | undefined;
  try {
    const [command, ...args] = process.argv.slice(2);
    const gate = command === 'gate' ? args.shift() : undefined;
    if (
      (command !== 'check' && !(gate && ['apply', 'accept-readiness', 'archive'].includes(gate))) ||
      args.length % 2
    )
      throw Error('Expected check --base SHA --head SHA [--change ID] --format json');
    const flags = new Map<string, string>();
    for (let i = 0; i < args.length; i += 2) {
      if (
        !['--base', '--head', '--change', '--format'].includes(args[i]) ||
        flags.has(args[i]) ||
        args[i + 1].startsWith('--')
      )
        throw Error('Invalid option: ' + args[i]);
      flags.set(args[i], args[i + 1]);
    }
    if (flags.get('--format') !== 'json') throw Error('Expected --format json');
    change = flags.get('--change') ?? null;
    if (gate && !change) throw Error('A lifecycle gate requires --change ID');
    const base = new Snapshot(flags.get('--base') ?? ''),
      head = new Snapshot(flags.get('--head') ?? '');
    evidence.revisions = {
      baseCommit: base.commit,
      headCommit: head.commit,
      baseTree: base.tree,
      headTree: head.tree
    };
    const effective = resolvePolicy(base, head, change, policyFindings, problems);
    evidence.adoption = effective.adoption;
    for (const b of effective.policy.budgets) {
      const id = effective.exception(b);
      if (id) exceptions.set('BUD-01:' + b.scope + ':' + b.metric, id);
    }
    input = {
      baseCommit: base.commit,
      headCommit: head.commit,
      baseTree: base.tree,
      headTree: head.tree,
      effectivePolicySha256: effective.policyHash,
      lockBlob: effective.lockBlob,
      profile: effective.policy.profile
    };
    if (gate && !isGreenfield(effective.policy.profile))
      throw Error('Lifecycle gates require an adopted greenfield profile');
    required = requirements(effective.policy, [...head.entries.keys()]);
    if (isGreenfield(effective.policy.profile)) {
      evidence.installation = verifyInstallation(effective.overrides.get('.architecture/runner.json')!);
      const record = (key: string, operation: () => { result: Result; raw: unknown }) => {
        try {
          const outcome = operation();
          evidence[key] = outcome.raw;
          results.push(outcome.result);
        } catch (error) {
          problems.push(key + ': ' + (error instanceof Error ? error.message : String(error)));
        }
      };
      const identity = input;
      let feature: unknown = {};
      record('lifecycle', () => {
        const scope = required.find((r) => r.check === 'lifecycle')!;
        if (!change) {
          if (head.commit !== base.commit) throw Error('Bind a change to this candidate');
          return lifecycleResult(scope, identity, { stage: 'baseline', blockers: [], gaps: [] });
        }
        const approval = approvalEvidence(base, head, change, effective.policy.roots);
        const design = new Snapshot(approval.design);
        const contract = changeDirectory(design, change) + '/contract.json';
        if (gate !== 'apply' && design.entries.has(contract)) feature = design.json(contract);
        return lifecycleResult(scope, identity, { ...approval, stage: gate ?? 'check' });
      });
      record('ownership', () =>
        projectOwnership(head, effective.policy, identity, required, effective.overrides)
      );
      if (policyFindings.some((f) => f.severity === 'error') || problems.length)
        throw Error('Candidate execution requires an authorized project policy');
      const schema = await postgresPlan(base, head, effective);
      evidence.schema = schema.receipt;
      try {
        evidence.database = await observePostgres(schema);
        if (schema.candidate) evidence.migrationQualification = qualifyPostgres(schema);
      } catch (error) {
        throw Error('PostgreSQL: ' + (error instanceof Error ? error.message : String(error)));
      }
      const workerState = mkdtempSync(join(tmpdir(), 'harness-workers-'));
      try {
        record('contracts', () =>
          projectContracts(base, head, effective.policy, identity, required, effective.overrides, feature, workerState)
        );
        record('transactions', () =>
          projectTransactions(
            head,
            effective.policy,
            identity,
            required,
            effective.overrides,
            evidence.ownership,
            schema,
            workerState
          )
        );
      } finally {
        rmSync(workerState, { recursive: true, force: true });
      }
    }
    scratch = realpathSync(mkdtempSync(join(tmpdir(), 'architecture-check-')));
    const dir = join(scratch, 'snapshot');
    mkdirSync(dir);
    head.materialize(
      dir,
      effective.overrides,
      problems,
      effective.policy.roots,
      isGreenfield(effective.policy.profile)
        ? [
            ...effective.policy.greenfield!.assets,
            ...(effective.policy.greenfield?.navigation ? [effective.policy.greenfield.navigation.workspace + '/index.html'] : []),
            ...required.flatMap((row) => row.expected.filter((p) => p.endsWith('.astro')))
          ]
        : []
    );
    if (effective.policy.profile === 'greenfield-astro@0.1.0') {
      const inventory = [
        ...effective.policy.greenfield!.assets,
        ...required.flatMap((r) => r.expected.filter((p) => p.endsWith('.astro')))
      ];
      evidence.materialized = Object.fromEntries(
        [...new Set(inventory)].map((p) => {
          const bytes = readFileSync(join(dir, p));
          if (!bytes.equals(head.read(p))) problems.push('Snapshot bytes differ for ' + p);
          return [p, createHash('sha256').update(bytes).digest('hex')];
        })
      );
    }
    for (const file of head.entries.keys())
      if (
        file.includes('/') &&
        file.endsWith('/package.json') &&
        !(
          isGreenfield(effective.policy.profile) &&
          effective.policy.greenfield?.workspaces.some((w) => w.manifest === file)
        ) &&
        effective.policy.roots.some((r) => file.startsWith(r + '/') || r.startsWith(file.slice(0, -12) + '/'))
      )
        problems.push('Unsupported nested resolver manifest: ' + file);
    if (effective.policy.greenfield?.workspaces.some((w) => w.role === 'astro')) {
      const toolchain = greenfieldToolchain(process.env.HARNESS_GREENFIELD_TOOLS!);
      if (
        toolchain.contentSha256 !== effective.policy.greenfield.toolchain.contentSha256 ||
        toolchain.lockSha256 !== effective.policy.greenfield.toolchain.lockSha256
      )
        throw Error('Unadopted Astro analyzer');
    }
    if (effective.policy.greenfield?.navigation) {
      // The graph analyzer operates on the committed project inventory.
      // Resolve installed React types in an independent copy of the same tree.
      const navigationDir = join(scratch, 'navigation');
      cpSync(dir, navigationDir, { recursive: true });
      const navigation = projectNavigation(navigationDir, effective.policy, input, required);
      evidence.navigation = navigation.raw;
      results.push(navigation.result);
    }
    const analyzed = analyze(dir, scratch, input, effective.policy, required, effective.exception);
    Object.assign(evidence, analyzed.evidence);
    results.push(...analyzed.results);
    if ((gate === 'accept-readiness' || gate === 'archive') && change) {
      const current = finish(
        change,
        input,
        required,
        results,
        evidence,
        policyFindings,
        problems,
        exceptions
      );
      const review = reviewEvidence(base, head, change, current, effective.policy.roots, gate === 'archive');
      evidence.conformance = review;
      for (const reason of review.blockers)
        policyFindings.push({
          rule: 'APR-01',
          id: 'APR-01:' + reason,
          severity: 'error',
          location: change,
          reason
        });
      problems.push(...review.gaps);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    problems.push(scratch ? message.replaceAll(scratch, '<runner>') : message);
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
  const report = finish(change, input, required, results, evidence, policyFindings, problems, exceptions);
  for (const diagnostic of report.verdict.incomplete) process.stderr.write(diagnostic + '\n');
  process.stdout.write(JSON.stringify(report) + '\n');
  process.exitCode = report.verdict.exit;
}
