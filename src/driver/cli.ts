#!/usr/bin/env node
import { mkdtempSync, realpathSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finish, profile, requirements } from '../core/public.js';
import type { Finding, Input, Required, Result } from '../core/public.js';
import { analyze } from '../profile/public.js';
import { Snapshot } from './git.js';
import { resolvePolicy } from './policy.js';
import { onboard } from './onboard.js';

if (process.argv[2] === 'onboard') onboard(process.argv.slice(3));
else check();

function check() {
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
    if (command !== 'check' || args.length % 2)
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
      profile
    };
    required = requirements(effective.policy, [...head.entries.keys()]);
    scratch = realpathSync(mkdtempSync(join(tmpdir(), 'architecture-check-')));
    const dir = join(scratch, 'snapshot');
    mkdirSync(dir);
    head.materialize(dir, effective.overrides, problems, effective.policy.roots);
    for (const file of head.entries.keys())
      if (
        file.includes('/') &&
        file.endsWith('/package.json') &&
        effective.policy.roots.some((r) => file.startsWith(r + '/') || r.startsWith(file.slice(0, -12) + '/'))
      )
        problems.push('Unsupported nested resolver manifest: ' + file);
    const analyzed = analyze(dir, scratch, input, effective.policy, required, effective.exception);
    Object.assign(evidence, analyzed.evidence);
    results = analyzed.results;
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
