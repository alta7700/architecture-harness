import { basename, extname } from 'node:path';
import { adoptionFile, digest, policyFile, finish, requirements } from '../core/public.js';
import type { Finding } from '../core/public.js';
import { resolvePolicy } from './policy.js';
import { postgresPlan } from './postgres.js';
import { git, Snapshot } from './git.js';
import { verifyInstallation } from './installation.js';
import { compareReports, reviewEvidence } from './lifecycle.js';
import { ancestor, changeDirectory } from './obligations.js';
import { adoptedTransition, hashBytes, planTransition, selectorFile, transitionFile } from './transition.js';

type Report = ReturnType<typeof finish>;

export interface TargetAuthorization {
  version: 1;
  authority: 'maintainer';
  decision: 'adopt';
  base: string;
  archive: string;
  change: string;
  ref: string;
  manifestSha256: string;
  adoptionSha256: string;
}
interface TaskReport {
  base: string;
  head: string;
  tree: string;
  policy: string;
  mode: string;
  uncached: boolean;
  change: string | null;
  schema: unknown;
  database: unknown;
  storefront?: { artifactSha256: string };
  verdict: { exit: number };
  tasks: { id: string; status: string; exit: number }[];
}
interface VerifiedPromotion {
  beforeArchive: Report;
  afterArchive: Report;
  baseline: Report;
  replay: Report;
  application: TaskReport;
  joined: {
    base: string;
    head: string;
    exit: number;
    policyOrigin: string;
    artifactSha256?: string;
    tree: string;
    schemaSha256: string;
    migrationSha256: string;
    effectivePolicySha256: string;
    change: string | null;
    transition: unknown;
  };
}
interface Promotion {
  base: string;
  archive: string;
  decision: string;
  preArchive: string;
  ref: string;
  change: string;
  // The trusted target job supplies this decision and independently obtained run outputs.
  authorization: TargetAuthorization;
  verify: () => VerifiedPromotion | Promise<VerifiedPromotion>;
}

type ResolveSchema = (
  base: Snapshot,
  head: Snapshot,
  effective: ReturnType<typeof resolvePolicy>
) => Promise<unknown>;
async function requirePass(
  report: Report,
  base: Snapshot,
  head: Snapshot,
  stage: string,
  change: string | null,
  installation: unknown,
  resolveSchema: ResolveSchema
) {
  const phase = report.evidence?.lifecycle as { stage?: string; blockers?: string[]; gaps?: string[] };
  if (
    report.verdict?.status !== 'pass' ||
    report.verdict.exit !== 0 ||
    !report.input ||
    report.input.headCommit !== head.commit ||
    report.input.headTree !== head.tree ||
    report.input.baseCommit !== base.commit ||
    report.input.baseTree !== base.tree ||
    phase?.stage !== stage ||
    phase.blockers?.length !== 0 ||
    phase.gaps?.length !== 0 ||
    report.change !== change ||
    digest(report.evidence.installation) !== digest(installation)
  )
    throw Error('Missing matching successful ' + stage + ' receipt for ' + head.commit);
  const findings: Finding[] = [],
    problems: string[] = [];
  const effective = resolvePolicy(base, head, change, findings, problems);
  const needed = requirements(effective.policy, [...head.entries.keys()]);
  const covered = finish(
    change,
    report.input,
    needed,
    report.adapterResults,
    report.evidence,
    findings,
    problems,
    new Map(
      effective.policy.budgets.flatMap((budget) => {
        const exception = effective.exception(budget);
        return exception ? [['BUD-01:' + budget.scope + ':' + budget.metric, exception] as const] : [];
      })
    )
  );
  const expectedSchema = await resolveSchema(base, head, effective);
  const schema = report.evidence.schema as {
    expected: unknown;
    history: unknown;
    migration: { ordered: { path: string }[] };
  };
  const observed = report.evidence.database as {
    version: number;
    schemaSha256: string;
    businessSchemaSha256: string;
    applied: unknown;
    appliedOrder: string[];
  };
  const ownership = JSON.parse(effective.overrides.get(effective.policy.greenfield!.ownership)!.toString());
  if (
    !schema ||
    !observed ||
    digest(needed) !== digest(report.required) ||
    digest(covered.verdict) !== digest(report.verdict) ||
    report.input.profile !== effective.policy.profile ||
    report.input.lockBlob !== effective.lockBlob ||
    report.input.effectivePolicySha256 !== effective.policyHash ||
    digest(report.evidence.adoption) !== digest(effective.adoption) ||
    digest(schema) !== digest(expectedSchema) ||
    digest(schema.expected) !== digest(ownership.databaseSchema) ||
    digest(schema.history) !== digest(ownership.histories) ||
    observed.version !== 1 ||
    observed.schemaSha256 !== ownership.databaseSchema.schemaSha256 ||
    observed.businessSchemaSha256 !== ownership.databaseSchema.businessSchemaSha256 ||
    !Array.isArray(observed.appliedOrder) ||
    digest(observed.appliedOrder) !==
      digest(schema.migration.ordered.map(({ path }) => basename(path, extname(path)))) ||
    digest(observed.applied) !== digest(ownership.histories.map((h: { rows: unknown }) => h.rows))
  )
    throw Error('Receipt is missing the adopted scope, effective policy or observed PostgreSQL schema');
}

export class AdoptionComparisonError extends Error {
  readonly exitCode: number;

  constructor(blockers: string[], gaps: string[]) {
    super([...blockers, ...gaps].join(', '));
    this.exitCode = gaps.length ? 2 : 1;
  }
}

export async function adoptTransition(
  request: Promotion,
  resolveSchema: ResolveSchema = async (base, head, effective) =>
    (await postgresPlan(base, head, effective)).receipt
) {
  const { ref, change } = request;
  if (!/^refs\/heads\/[A-Za-z0-9][A-Za-z0-9./_-]*$/.test(ref)) throw Error('Expected full target branch ref');
  git('check-ref-format', ref);
  if (git('rev-parse', '--verify', ref).toString().trim() !== request.base)
    throw Error('Trusted target has moved');
  const base = new Snapshot(request.base),
    archived = new Snapshot(request.archive);
  const proposed = new Snapshot(request.decision),
    beforeArchive = new Snapshot(request.preArchive);
  const runner = verifyInstallation(base.read('.architecture/runner.json'));
  if (
    git('rev-list', '--parents', '-n', '1', proposed.commit).toString().trim() !==
    proposed.commit + ' ' + archived.commit
  )
    throw Error('Adoption decision must be a separate direct child of the accepted archive');
  ancestor(base.commit, beforeArchive.commit);
  ancestor(beforeArchive.commit, archived.commit);
  if (
    beforeArchive.commit === archived.commit ||
    changeDirectory(beforeArchive, change) !== 'openspec/changes/' + change ||
    !changeDirectory(archived, change).startsWith('openspec/changes/archive/')
  )
    throw Error('Expected separate active and relocated archive gate revisions');
  const plan = planTransition(base, archived, change);
  if (!plan || plan.mode !== 'candidate') throw Error('Archive does not resolve its approved transition');
  const marker = {
    change,
    manifestSha256: plan.identity.manifestSha256,
    packageCommit: plan.identity.packageCommit,
    archived: archived.commit,
    decisionCommit: plan.identity.decisionCommit
  };
  if (
    proposed.entries.get(adoptionFile)?.mode !== '100644' ||
    digest(proposed.json(adoptionFile)) !==
      digest({ ...base.json(adoptionFile), origin: archived.commit, schemaTransition: marker }) ||
    proposed.entries.has(transitionFile) ||
    proposed.entries.has(selectorFile)
  )
    throw Error('Adoption must consume the transition and adopt exactly the archived policy');
  const approval: TargetAuthorization = {
    version: 1,
    authority: 'maintainer',
    decision: 'adopt',
    base: base.commit,
    archive: archived.commit,
    change,
    ref,
    manifestSha256: marker.manifestSha256,
    adoptionSha256: hashBytes(proposed.read(adoptionFile))
  };
  if (digest(request.authorization) !== digest(approval))
    throw Error('Missing independent target-side approval of this adoption');
  const changedPaths = git('diff', '--name-only', '--no-renames', '-z', archived.commit, proposed.commit)
    .toString()
    .split('\0')
    .filter(Boolean)
    .sort();
  if (digest(changedPaths) !== digest([adoptionFile, transitionFile, selectorFile].sort()))
    throw Error('Adoption decision changed the archived implementation or other settings');
  if (adoptedTransition(proposed)?.identity.manifestSha256 !== marker.manifestSha256)
    throw Error('The next baseline lost its accepted schema');
  const receipts = await request.verify();
  const roots = archived.json(policyFile).roots;
  for (const [head, report] of [
    [beforeArchive, receipts.beforeArchive],
    [archived, receipts.afterArchive]
  ] as const) {
    await requirePass(report, base, head, 'archive', change, runner, resolveSchema);
    const review = reviewEvidence(base, head, change, report, roots, true);
    if (
      review.blockers.length ||
      review.gaps.length ||
      !review.receipts?.acceptance ||
      !review.receipts.model
    )
      throw Error('Archive evidence is incomplete: ' + [...review.blockers, ...review.gaps].join(', '));
    if (digest(report.evidence.conformance) !== digest(review))
      throw Error('Archive receipt differs from committed decisions');
  }
  for (const report of [receipts.baseline, receipts.replay])
    await requirePass(report, proposed, proposed, 'baseline', null, runner, resolveSchema);
  const compared = compareReports(proposed, proposed, proposed, null, receipts.baseline, receipts.replay, true);
  if (compared.blockers.length || compared.gaps.length) {
    if (compared.scopedTransactions) throw new AdoptionComparisonError(compared.blockers, compared.gaps);
    throw Error([...compared.blockers, ...compared.gaps].join(', '));
  }
  const application = receipts.application,
    joined = receipts.joined,
    nx = proposed.json('.architecture/nx-tasks.json');
  const targets = nx.targets.map((task: string) => nx.project + ':' + task).sort();
  if (
    application.base !== proposed.commit ||
    application.head !== proposed.commit ||
    application.policy !== proposed.commit ||
    application.tree !== proposed.tree ||
    application.mode !== 'full' ||
    application.uncached !== true ||
    application.verdict?.exit !== 0 ||
    !Array.isArray(application.tasks) ||
    application.tasks.some((t) => t.status !== 'passed' || t.exit !== 0) ||
    !targets.length ||
    digest(application.tasks.map((t) => t.id).sort()) !== digest(targets)
  )
    throw Error('Next baseline needs a complete uncached Nx receipt');
  if (
    application.change !== null ||
    !application.schema ||
    !application.database ||
    digest(application.schema) !== digest(receipts.baseline.evidence.schema) ||
    digest(application.database) !== digest(receipts.baseline.evidence.database)
  )
    throw Error('Next application observations differ from the independently checked baseline');
  const acceptedSchema = receipts.baseline.evidence.schema as {
    expected: { schemaSha256: string };
    migration: { sha256: string };
  };
  if (
    joined?.tree !== proposed.tree ||
    joined.schemaSha256 !== acceptedSchema.expected.schemaSha256 ||
    joined.migrationSha256 !== acceptedSchema.migration.sha256 ||
    joined.effectivePolicySha256 !== receipts.baseline.input?.effectivePolicySha256 ||
    joined.change !== null ||
    joined.transition !== null ||
    joined?.exit !== 0 ||
    joined.base !== proposed.commit ||
    joined.head !== proposed.commit ||
    joined.policyOrigin !== archived.commit ||
    (nx.storefrontEvidenceTarget &&
      (!/^[a-f0-9]{64}$/.test(joined.artifactSha256 ?? '') ||
        joined.artifactSha256 !== application.storefront?.artifactSha256))
  )
    throw Error('Missing independent next-baseline join');
  // The caller supplies the target repository. Git checks the old SHA while holding the ref lock.
  git('update-ref', '--no-deref', ref, proposed.commit, base.commit);
  return {
    ref,
    base: base.commit,
    archive: archived.commit,
    decision: proposed.commit,
    manifestSha256: plan.identity.manifestSha256,
    admissionSha256: digest(approval)
  };
}
