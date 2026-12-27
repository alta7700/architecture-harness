import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { git, jsonAt, resolveBase, rev, same } from './project.mjs';
import { installRelease, releases, verifyCurrent, versionOf } from './releases.mjs';
import { inspectUpgradeInputs } from './preflight.mjs';
import { prepareProposal, publishLocal, encode, proposalPath } from './proposal.mjs';
import { baseline, prospective } from './verification.mjs';
import {
  adoptionPayload,
  externalRecord,
  integrate,
  ownerStatement,
  recordDecision,
  recordReview,
  reviewContext,
} from './decision.mjs';
import { hostedTarget, publishPR } from './hosted.mjs';

const strings = ['to', 'base', 'review', 'review-sha256', 'owner', 'owner-sha256', 'evidence-dir'];
const options = Object.fromEntries(strings.map((k) => [k, { type: 'string' }]));
for (const k of ['pr', 'resume', 'integrate']) options[k] = { type: 'boolean' };
const kit = fileURLToPath(new URL('../../../', import.meta.url));
let receiptDirectory;
async function upgrade() {
  const { values, positionals } = parseArgs({ options, allowPositionals: true });
  if (positionals.length !== 1 || positionals[0] !== 'upgrade' || !['0.3.0', '0.3.1'].includes(values.to))
    throw Error('Usage: harness upgrade --to 0.3.1|0.3.0 [--base dev] [--pr] [--resume] [--integrate]');
  if (
    (values.integrate && (!values.resume || values.pr)) ||
    ((values.review || values.owner) && !values.resume) ||
    (values.owner && !values.review)
  )
    throw Error('Decision records require --resume; local integration needs an owner and cannot target a PR');
  const project = realpathSync(process.cwd());
  same(
    realpathSync(git(project, ['rev-parse', '--show-toplevel']).toString().trim()),
    project,
    'Run harness upgrade in the project root',
  );
  const { base, ref, branch } = resolveBase(project, values.base);
  const old = versionOf(jsonAt(project, base, '.architecture/runner.json'));
  if (old !== values.to && old !== '0.2.1')
    throw Error('Qualified transitions start at 0.2.1 and target 0.3.0 or 0.3.1');
  const area = resolve(
    values['evidence-dir'] ?? join(homedir(), '.cache', 'architecture-harness', 'evidence'),
  );
  const proposedPath = relative(project, area);
  if (!proposedPath.startsWith('../') && !isAbsolute(proposedPath))
    throw Error('Select an external evidence directory');
  mkdirSync(area, { recursive: true, mode: 0o700 });
  const relativePath = relative(project, realpathSync(area));
  if (!relativePath.startsWith('../') && !isAbsolute(relativePath))
    throw Error('Select an external evidence directory');
  receiptDirectory = mkdtempSync(join(realpathSync(area), 'upgrade-'));
  const temp = mkdtempSync(join(tmpdir(), 'harness-upgrade-installs-'));
  try {
    const source = installRelease(kit, temp, old);
    const target = values.to === old ? source : installRelease(kit, temp, values.to);
    const adminUrl = process.env.HARNESS_POSTGRES_URL;
    const runBaseline = (sha, active, stage) =>
      baseline(project, sha, active, target, adminUrl, join(receiptDirectory, stage));
    if (old === values.to) {
      verifyCurrent(project, base, source);
      const receipt = await runBaseline(base, source, 'current');
      if (values.resume && git(project, ['ls-tree', base, '--', proposalPath]).length) {
        const accepted = jsonAt(project, base, proposalPath);
        git(project, ['merge-base', '--is-ancestor', accepted.base, base]);
        const original = installRelease(
          kit,
          temp,
          versionOf(jsonAt(project, accepted.base, '.architecture/runner.json')),
        );
        await runBaseline(accepted.base, original, 'historical');
      }
      return { phase: 'verified current release', ref, release: old, receipt, exit: 0 };
    }
    const result = await inspectUpgradeInputs({ project, branch, adminUrl, source, target });
    if (result.exit) return result;
    const candidate = await prepareProposal(project, result, source, target);
    const original = await runBaseline(base, source, 'original');
    const proof = await prospective(project, result, candidate, source, target, adminUrl, receiptDirectory);
    const context = reviewContext(project, result, candidate, proof.sha256);
    same(rev(project, ref), base, 'Project target changed during verification');
    const current = git(project, ['for-each-ref', '--format=%(objectname)', candidate.ref]).toString().trim();
    const proposal = {
      phase: 'ready for independent review',
      base,
      origin: candidate.origin,
      reviewBranch: candidate.ref,
      original,
      prospective: proof.sha256,
      reviewContext: context,
      exit: 0,
    };
    writeFileSync(join(receiptDirectory, 'review-context.json'), encode(context));
    if (!values.review) {
      if (values.integrate) throw Error('Integration requires the external review and owner records');
      publishLocal(project, ref, base, candidate.ref, candidate.origin);
      if (values.pr)
        proposal.pr = publishPR(project, result, candidate, hostedTarget(project, result, rev(kit, 'HEAD')));
      return proposal;
    }
    const external = externalRecord(project, values.review, values['review-sha256']);
    const review = recordReview(project, context, external),
      payload = adoptionPayload(project, context, review);
    const statement = ownerStatement(context, review, payload);
    writeFileSync(join(receiptDirectory, 'adoption.json'), payload.bytes);
    writeFileSync(join(receiptDirectory, 'owner-statement.json'), encode(statement));
    if (!values.owner) {
      if (values.integrate) throw Error('An exact external owner decision is required to integrate');
      publishLocal(project, ref, base, candidate.ref, review.revision, candidate.origin);
      const report = {
        ...proposal,
        phase: 'ready for owner decision',
        review,
        adoptionSha256: payload.sha256,
        ownerStatement: statement,
      };
      if (values.pr)
        report.pr = publishPR(
          project,
          result,
          candidate,
          hostedTarget(project, result, rev(kit, 'HEAD')),
          candidate.origin,
        );
      return report;
    }
    const owner = externalRecord(project, values.owner, values['owner-sha256']);
    const decision = recordDecision(project, context, review, payload, owner);
    const final = await runBaseline(decision, target, 'decision');
    if (current === candidate.origin)
      publishLocal(project, ref, base, candidate.ref, review.revision, candidate.origin);
    publishLocal(project, ref, base, candidate.ref, decision, review.revision);
    const report = {
      phase: 'verified local decision',
      base,
      origin: candidate.origin,
      review: review.revision,
      decision,
      reviewer: context.reviewer,
      maintainer: context.maintainer,
      reviewSha256: external.hash,
      ownerSha256: owner.hash,
      final,
      exit: 0,
    };
    if (values.pr)
      report.pr = publishPR(
        project,
        result,
        candidate,
        hostedTarget(project, result, rev(kit, 'HEAD')),
        review.revision,
      );
    if (values.integrate) {
      integrate(project, ref, base, decision);
      report.replayed = await runBaseline(rev(project, ref), target, 'integrated');
      report.historical = await runBaseline(base, source, 'historical');
      report.phase = 'integrated and replayed local decision';
    }
    return report;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
try {
  const result = await upgrade();
  console.log(JSON.stringify({ ...result, evidenceDirectory: receiptDirectory }, null, 2));
  process.exitCode = result.exit;
} catch (error) {
  console.log(
    JSON.stringify(
      {
        phase: 'upgrade',
        exit: error.exit ?? 2,
        diagnostic: error.message,
        findings: error.diagnostics,
        evidenceDirectory: receiptDirectory,
      },
      null,
      2,
    ),
  );
  process.exitCode = error.exit ?? 2;
}
