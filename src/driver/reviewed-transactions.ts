import { digest, isGreenfield, policyFile } from '../core/public.js';
import type { Finding, finish } from '../core/public.js';
import { Snapshot } from './git.js';
import { resolvePolicy } from './policy.js';
import { postgresPlan, postgresWorker, sharedBindings, sharedProof } from './postgres.js';

type Report = ReturnType<typeof finish>;
type Diagnostics = { blockers: string[]; gaps: string[] };
type Row = {
  command: string; branch?: string; mode?: string; table?: string; schedule?: string; faultOwner?: string;
};
type CommandComparison = { complete: boolean; verified: Map<string, Row> };
type Fixture = { version: number; sha256: string; catalog: unknown };
type Transactions = {
  observed: Row[];
  sharedCommands: Row[];
  schemaTransition: { schema: Fixture; businessSchemaSha256: string };
};

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

// Only the comparison copy is changed. The evidence commit and the reviewer's
// digest continue to identify the complete, original capture.
export function compareTransactionEvidence(
  base: Snapshot, head: Snapshot, change: string | null, report: Report, diagnostics: Diagnostics
) {
  const proofs = new Map<string, CommandComparison>();
  try {
    if (!isGreenfield(base.json(policyFile).profile)) return proofs;
    const findings: Finding[] = [], problems: string[] = [];
    const effective = resolvePolicy(base, head, change, findings, problems);
    const commands = sharedBindings(effective).filter((entry) => entry.recipe.shared.persistedReceipt);
    if (!commands.length) return proofs;
    for (const { id } of commands) proofs.set(id, { complete: false, verified: new Map() });
    if (findings.length || problems.length) throw Error('Cannot resolve protected receipt inputs');
    if (report.change !== change || report.input?.baseCommit !== base.commit ||
        report.input.baseTree !== base.tree || report.input.headCommit !== head.commit ||
        report.input.headTree !== head.tree)
      throw Error('Transaction evidence has the wrong Git revision or tree');

    const context = postgresPlan(base, head, effective);
    const tx = report.evidence.transactions as Transactions;
    const schema = tx?.schemaTransition?.schema;
    const expected = context.receipt.expected.businessSchemaSha256;
    if (digest(report.evidence.schema) !== digest(context.receipt) ||
        schema?.version !== 1 || schema.sha256 !== expected || !schema.catalog ||
        tx.schemaTransition.businessSchemaSha256 !== expected ||
        digest({ version: 1, catalog: schema.catalog }) !== expected)
      throw Error('Cannot establish the reviewed transaction catalog');
    const seen = new Set<string>();
    for (const { id, command, recipe } of commands) {
      try {
        if (seen.has(id)) throw Error('Duplicate protected receipt command');
        seen.add(id);
        const plan = sharedProof(base, head, effective, context, command, recipe);
        if (plan?.version !== 3) throw Error('Missing protected version 3 proof');
        if (!Array.isArray(tx.observed)) throw Error('Missing reviewed transaction observations');
        const summaries = Array.isArray(tx.sharedCommands)
          ? tx.sharedCommands.filter((row) => row?.command === id) : [];
        const positions = tx.observed.flatMap((row, i) => row?.command === id ? [i] : []);
        const outcome = postgresWorker(context.root, 'review-receipts', {
          plan, catalog: schema.catalog, rows: positions.map((i) => tx.observed[i]), summary: summaries.length === 1 ? summaries[0] : undefined
        });
        for (const item of outcome.blocking)
          diagnostics.blockers.push(id + ' at ' + head.commit + ': ' + item.reason);
        for (const item of outcome.gaps)
          diagnostics.gaps.push(id + ' at ' + head.commit + ': ' + item.reason);
        const proof = proofs.get(id)!;
        proof.complete = outcome.blocking.length === 0 && outcome.gaps.length === 0;
        if (!Array.isArray(outcome.identities) || positions.length !== outcome.identities.length ||
            (proof.complete && (!positions.length || outcome.identities.some((v: unknown) => v === null)))) {
          proof.complete = false;
          throw Error('Missing verified transaction identities');
        }
        const stablePlan = digest({ ...plan, proofContext: { ...plan.proofContext, head: '<verified head>' } });
        positions.forEach((position, i) => {
          const value = outcome.identities[i];
          if (value === null) return;
          if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
            throw Error('Invalid verified transaction identity');
          const { mode, branch, schedule, table, faultOwner } = tx.observed[position];
          const coordinate = digest({ mode, branch, schedule, table, faultOwner });
          const identity = { command: id, plan: stablePlan, observation: value };
          proof.verified.set(coordinate, identity);
          tx.observed[position] = identity;
        });
      } catch (error) {
        proofs.get(id)!.complete = false;
        diagnostics.gaps.push(id + ' at ' + head.commit + ': ' + message(error));
      }
    }
  } catch (error) {
    diagnostics.gaps.push('Transaction evidence at ' + head.commit + ': ' + message(error));
  }
  return proofs;
}

// Compare positive facts that survive a different row's proof gap. Missing
// positions are diagnosed by replay and cannot establish a changed value.
export function comparePartialProofs(
  left: ReturnType<typeof compareTransactionEvidence>, right: ReturnType<typeof compareTransactionEvidence>,
  reviewed: Report, submitted: Report
) {
  const captures = [reviewed, submitted].map((r) => r.evidence.transactions as Transactions);
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(id), b = right.get(id);
    if (a?.complete && b?.complete) continue;
    const comparable = new Set<Row>();
    for (const [coordinate, row] of a?.verified ?? []) {
      const other = b?.verified.get(coordinate);
      if (other) {
        comparable.add(row);
        comparable.add(other);
      }
    }
    const bothSummaries = captures.every((tx) =>
      Array.isArray(tx?.sharedCommands) && tx.sharedCommands.filter((row) => row?.command === id).length === 1
    );
    for (const tx of captures) {
      // Filtering only unmatched rows keeps the global order of every common
      // verified row relative to the legacy commands and other receipt proofs.
      if (Array.isArray(tx?.observed))
        tx.observed = tx.observed.filter((row) => row?.command !== id || comparable.has(row));
      if (!bothSummaries && Array.isArray(tx?.sharedCommands))
        tx.sharedCommands = tx.sharedCommands.filter((row) => row?.command !== id);
    }
  }
  if ([...left.values(), ...right.values()].some((p) => !p.complete)) {
    // When an entire collection is absent there is no pair to compare for it.
    // The failed proof still reports the gap; other evidence remains comparable.
    if (!captures.every(Boolean)) {
      delete reviewed.evidence.transactions;
      delete submitted.evidence.transactions;
    } else {
      for (const key of ['sharedCommands', 'observed'] as const)
        if (!captures.every((tx) => Array.isArray(tx[key])))
          for (const tx of captures) Reflect.deleteProperty(tx, key);
    }
  }
}
