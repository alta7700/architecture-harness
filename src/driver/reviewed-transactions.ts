import { digest, isGreenfield, policyFile } from '../core/public.js';
import type { Finding, finish } from '../core/public.js';
import { Snapshot } from './git.js';
import { resolvePolicy } from './policy.js';
import { postgresPlan, postgresWorker, sharedBindings, sharedProof } from './postgres.js';

type Report = ReturnType<typeof finish>;
type Diagnostics = { blockers: string[]; gaps: string[] };
type Row = { command: string };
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
  try {
    if (!isGreenfield(base.json(policyFile).profile)) return;
    const findings: Finding[] = [], problems: string[] = [];
    const effective = resolvePolicy(base, head, change, findings, problems);
    const commands = sharedBindings(effective).filter((entry) => entry.recipe.shared.persistedReceipt);
    if (!commands.length) return;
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
    if (!Array.isArray(tx.observed) || !Array.isArray(tx.sharedCommands))
      throw Error('Missing reviewed transaction inventory');
    const seen = new Set<string>();
    for (const { id, command, recipe } of commands) {
      try {
        if (seen.has(id)) throw Error('Duplicate protected receipt command');
        seen.add(id);
        const plan = sharedProof(base, head, effective, context, command, recipe);
        if (plan?.version !== 3) throw Error('Missing protected version 3 proof');
        const summaries = tx.sharedCommands.filter((row) => row.command === id);
        if (summaries.length !== 1) throw Error('Missing unique transaction summary');
        const positions = tx.observed.flatMap((row, i) => row.command === id ? [i] : []);
        const outcome = postgresWorker(context.root, 'review-receipts', {
          plan, catalog: schema.catalog, rows: positions.map((i) => tx.observed[i]), summary: summaries[0]
        });
        if (outcome.gaps || outcome.blocking) {
          for (const item of outcome.blocking)
            diagnostics.blockers.push(id + ' at ' + head.commit + ': ' + item.reason);
          for (const item of outcome.gaps)
            diagnostics.gaps.push(id + ' at ' + head.commit + ': ' + item.reason);
          if (!outcome.gaps.length && !outcome.blocking.length) throw Error('Missing replay verdict');
          continue;
        }
        if (!positions.length || !Array.isArray(outcome.identities) || positions.length !== outcome.identities.length ||
            !outcome.identities.every((v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)))
          throw Error('Missing verified transaction identities');
        const stablePlan = digest({ ...plan, proofContext: { ...plan.proofContext, head: '<verified head>' } });
        positions.forEach((position, i) => {
          const identity = { command: id, plan: stablePlan, observation: outcome.identities[i] };
          tx.observed[position] = identity;
        });
      } catch (error) {
        diagnostics.gaps.push(id + ' at ' + head.commit + ': ' + message(error));
      }
    }
  } catch (error) {
    diagnostics.gaps.push('Transaction evidence at ' + head.commit + ': ' + message(error));
  }
}
