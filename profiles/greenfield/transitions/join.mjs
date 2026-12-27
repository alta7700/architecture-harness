import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { canonicalDigest } from '../toolchain/postgres-schema.mjs';

function requireEvidence(ok, message) {
  if (!ok) throw Error(message);
}
// A regular stdin file lets both processes handle large proofs without waiting
// for space on a synchronous pipe. The directory is private to this invocation.
export function runSharedReplay(checker, request, timeout) {
  const dir = mkdtempSync(join(tmpdir(), 'harness-shared-replay-'));
  const path = join(dir, 'proof.json');
  let fd;
  try {
    writeFileSync(path, JSON.stringify(request), { mode: 0o600 });
    fd = openSync(path, 'r');
    const worker = join(checker, 'node_modules/architecture-harness-greenfield-tools/postgres-worker.mjs');
    const child = spawnSync(process.execPath, [worker, 'shared-replay'], {
      encoding: 'utf8',
      stdio: [fd, 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
      timeout,
    });
    if (child.error) throw child.error;
    return child;
  } finally {
    if (fd !== undefined) closeSync(fd);
    rmSync(dir, { recursive: true, force: true });
  }
}
function qualifiedUpgrade(expected, q, db) {
  const { priorHistory, priorCatalog, priorTables, allTables, seeds, firstTable } =
    expected.qualificationInputs;
  requireEvidence(
    q?.version === 1 &&
      q.planSha256 === expected.schema.migration.sha256 &&
      [q.cleanInstall, q.upgraded].every((v) => v?.repeated && same(v.observation, db)),
    'Missing qualified clean install or seeded upgrade',
  );
  const rollback = q.rollback;
  requireEvidence(
    rollback?.sqlstate === '22012' &&
      rollback.firstTable === firstTable &&
      rollback.before?.schemaSha256 === priorCatalog.schemaSha256 &&
      rollback.before?.businessSchemaSha256 === priorCatalog.businessSchemaSha256 &&
      same(
        rollback.before?.applied,
        priorHistory.map((h) => h.rows),
      ),
    'Missing observed rollback to the original database',
  );
  const verifyRows = (rows, tables) =>
    rows &&
    same(Object.keys(rows).sort(), [...tables].sort()) &&
    Object.values(rows).every(
      (r) => Number.isSafeInteger(r.count) && r.count >= 0 && /^[0-9a-f]{64}$/.test(r.sha256),
    );
  requireEvidence(
    verifyRows(rollback.retained, priorTables) &&
      [q.cleanInstall, q.upgraded].every((v) => verifyRows(v.rows, allTables)) &&
      priorTables.every((t) => same(q.upgraded.rows[t], rollback.retained[t])) &&
      seeds.seeds.every(
        (s) => q.upgraded.rows[s.table].count >= q.cleanInstall.rows[s.table].count + s.rows.length,
      ),
    'Missing retained seeded data after upgrade and rollback',
  );
}
function sharedOutcome(command, tx) {
  const actual = tx.sharedCommands.find((c) => c.command === command.command);
  const runs = tx.observed.filter((r) => r.command === command.command);
  requireEvidence(
    actual.isolation === command.isolation &&
      same(
        actual.preconditions,
        command.preconditions.map((table) => ({ table, commandFirst: true, contenderFirst: true })),
      ) &&
      same(
        actual.participants.map((p) => [p.owner, p.operation, p.writes]),
        command.participants.map((p) => [p.owner, p.operation, p.writes]),
      ),
    'Participant or conflict inventory differs for ' + command.command,
  );
  const find = (mode, properties = {}) => {
    const matches = runs.filter(
      (r) => r.mode === mode && Object.entries(properties).every(([k, v]) => r[k] === v),
    );
    requireEvidence(
      matches.length === 1 && !matches[0].trace?.failure,
      'Missing unique ' + mode + ' observation for ' + command.command,
    );
    return matches[0];
  };
  const successes = command.branches.filter((b) => b.kind === 'success');
  for (const branch of command.branches) {
    const run = find('branch', { branch: branch.id });
    requireEvidence(
      same(run.trace.value, branch.result) && same(run.after, branch.state),
      'Missing independent state for ' + branch.id,
    );
  }
  for (const participant of actual.participants) {
    const expectedBranches = command.branches
      .filter((b) => b.participants.includes(participant.owner))
      .map((b) => b.id);
    const reached = new Set(participant.observations.flatMap((o) => o.targets));
    requireEvidence(
      same(participant.observations.map((o) => o.branch).sort(), expectedBranches.sort()) &&
        participant.observations.every(
          (o) => o.sameTransaction === true && o.isolation === command.isolation && o.sites?.length,
        ) &&
        same([...reached].sort(), [...participant.writes].sort()),
      'Missing participant write evidence for ' + participant.owner,
    );
    for (const branch of successes.filter((b) => b.participants.includes(participant.owner))) {
      const fault = find('fault', { branch: branch.id, faultOwner: participant.owner });
      requireEvidence(
        fault.trace.injected && same(fault.after, command.empty),
        'Missing rollback after ' + participant.owner,
      );
    }
    const late = find('late').trace.expiry;
    requireEvidence(
      ['during', 'after'].every(
        (stage) =>
          late?.[stage]?.[participant.operation]?.refused &&
          late[stage][participant.operation].dispatched === 0,
      ),
      'Missing scoped operation expiry for ' + participant.owner,
    );
  }
  const expiry = find('late').trace.expiry;
  for (const stage of ['during', 'after']) {
    requireEvidence(
      same(Object.keys(expiry[stage]).sort(), Object.keys(command.late).sort()) &&
        Object.values(expiry[stage]).every((v) => v.refused && v.dispatched === 0),
      'Incomplete expiry evidence for ' + command.command,
    );
  }
  const attempts = [...new Set(successes.map((b) => b.arguments[command.recovery.argumentIndex]))];
  requireEvidence(
    actual.recoveries?.length === successes.length,
    'Incomplete stable attempt recovery inventory',
  );
  for (const success of successes) {
    const branch = { branch: success.id };
    const last = find('before-commit', branch),
      lost = find('lost-commit', branch),
      retry = find('retry', branch);
    const recovery = actual.recoveries.find((r) => r.branch === success.id);
    const lookup = retry.trace.events.find((e) => e.sql === command.recoveryRead && e.recovery);
    const attempt = 'attempt-' + (attempts.indexOf(success.arguments[command.recovery.argumentIndex]) + 1);
    requireEvidence(
      recovery?.attempt === attempt &&
        recovery.beforeWrites &&
        recovery.parameterMatches &&
        recovery.rowMatches &&
        recovery.rows === 1 &&
        lookup?.recovery.parameterMatches &&
        lookup.recovery.rowMatches &&
        lookup.recovery.rows === 1,
      'Retry did not identify its original committed attempt for ' + success.id,
    );
    requireEvidence(
      last.trace.injected &&
        same(last.after, command.empty) &&
        lost.trace.injected &&
        lost.trace.committed &&
        same(lost.trace.value, command.unknownResult) &&
        same(lost.after, success.state) &&
        same(retry.before, lost.after) &&
        same(retry.after, success.state) &&
        same(retry.trace.value, success.result),
      'Missing final rollback or recovery evidence for ' + command.command,
    );
  }
  for (const [table, conflict] of Object.entries(command.conflicts)) {
    for (const order of ['commandFirst', 'contenderFirst']) {
      const row = find('conflict-' + order, { table });
      requireEvidence(
        row.trace.waited &&
          same(row.trace.value, conflict[order].result) &&
          same(row.after, conflict[order].state),
        'Missing ' + order + ' observation for ' + table,
      );
    }
  }
}

export function matchingBaselineDatabase(left, right) {
  if (![left, right].every((database) => /^18\d{4}$/.test(database?.server))) return false;
  const { server: leftVersion, ...leftCatalog } = left;
  const { server: rightVersion, ...rightCatalog } = right;
  return same(leftCatalog, rightCatalog);
}

export function verifySchemaPair(expected, application, harness, upgradeBaseline = false) {
  const { schema, change, shared } = expected;
  const evidence = harness.evidence;
  requireEvidence(
    application.change === change &&
      harness.change === change &&
      same(application.schema, schema) &&
      same(evidence.schema, schema) &&
      harness.input.effectivePolicySha256 === schema.effectivePolicySha256,
    'Schema decision, policy, submitted change or migration inputs differ from Git',
  );
  const db = evidence.database;
  requireEvidence(
    (upgradeBaseline
      ? change === null &&
        harness.evidence.lifecycle?.stage === 'baseline' &&
        application.base === application.head &&
        matchingBaselineDatabase(application.database, db)
      : same(application.database, db)) &&
      db?.version === 1 &&
      /^18\d{4}$/.test(db.server) &&
      db.schemaSha256 === schema.expected.schemaSha256 &&
      db.businessSchemaSha256 === schema.expected.businessSchemaSha256 &&
      same(
        db.appliedOrder,
        schema.migration.ordered.map((row) =>
          row.path
            .split('/')
            .at(-1)
            .replace(/\.[^.]+$/, ''),
        ),
      ) &&
      same(
        db.applied,
        schema.history.map((h) => h.rows),
      ),
    'Observed PostgreSQL schema or journal differs across the independent jobs',
  );
  const tx = evidence.transactions;
  requireEvidence(
    tx?.exit === 0 &&
      tx.schemaTransition?.businessSchemaSha256 === db.businessSchemaSha256 &&
      same(
        tx.schemaTransition.historyTables,
        schema.history.map((h) => h.table),
      ),
    'Missing independent transaction fixture observation',
  );
  const fixture = tx.schemaTransition;
  const { privileges, previousCommands } = expected.qualificationInputs;
  requireEvidence(
    fixture.schema?.version === 1 &&
      fixture.schema?.sha256 === db.businessSchemaSha256 &&
      canonicalDigest({ version: 1, catalog: fixture.schema.catalog }) === db.businessSchemaSha256 &&
      same(
        fixture.addedPrivileges,
        [...privileges].map((p) => [p.role, p.object, p.privilege].join('|')).sort(),
      ) &&
      same(Object.keys(fixture.seeds).sort(), [...previousCommands].sort()) &&
      Object.values(fixture.seeds).every((v) => /^[a-f0-9]{64}$/.test(v)),
    'Missing fixture schema, old command seed or privilege evidence',
  );
  if (schema.transition) {
    qualifiedUpgrade(expected, evidence.migrationQualification, db);
    requireEvidence(
      application.mode === 'full' &&
        application.uncached === true &&
        application.tasks?.every((t) => t.status === 'passed' && t.exit === 0),
      'Missing complete uncached application tasks',
    );
  }
  const failures = [];
  // The current installed plan enumerates all protected operations. Earlier
  // pinned releases retain their original comparison and inventory formats.
  if (Object.hasOwn(expected, 'transactionCommands')) {
    const registered = new Set(expected.transactionCommands);
    const scoped = new Set(shared.filter((c) => c.proof).map((c) => c.command));
    const { hasTransactionRunReference } = createRequire(import.meta.url)(
      join(process.env.HARNESS_CHECKER, 'node_modules/architecture-harness/dist/driver/reviewed-transactions.js')
    );
    if (!Array.isArray(tx.observed) || tx.observed.some((row) => !registered.has(row?.command) ||
        (!scoped.has(row.command) && hasTransactionRunReference(row))))
      failures.push({ code: 2, message: 'Unknown or misattributed transaction observation' });
  }
  const summaries = tx.sharedCommands ?? [];
  if (!Array.isArray(summaries) ||
      !same(summaries.map((c) => c?.command).sort(), shared.map((c) => c.command).sort()))
    failures.push({ code: 2, message: 'Shared transaction inventory differs from the accepted command bindings' });
  const parentLocks = tx.parentLocks === undefined ? [] : tx.parentLocks;
  const lockCommands = shared.filter((c) => Object.hasOwn(c, 'parentLock')).map((c) => c.command);
  if (!Array.isArray(parentLocks) || !same(parentLocks.map((p) => p?.command).sort(), lockCommands.sort()))
    failures.push({ code: 2, message: 'Parent lock evidence inventory differs from the accepted command bindings' });
  for (const command of shared) {
    try {
      if (Object.hasOwn(command, 'parentLock') && command.proof?.version !== 2)
        throw Error('Unsupported or missing proof for parent lock: ' + command.command);
      if (!command.participants.some((p) => p.access === 'read') && !command.recovery?.claim) {
        sharedOutcome(command, tx);
        continue;
      }
      requireEvidence(
        command.proof?.version === (command.persistedReceipt ? 3 : 2),
        'Missing Git-derived transaction proof plan',
      );
      const matches = Array.isArray(summaries) ? summaries.filter((c) => c?.command === command.command) : [];
      const child = runSharedReplay(process.env.HARNESS_CHECKER, {
        plan: command.proof,
        catalog: fixture.schema.catalog,
        rows: Array.isArray(tx.observed) ? tx.observed.filter((row) => row?.command === command.command) : [],
        summary: matches.length === 1 ? matches[0] : undefined,
        parentLocks: Array.isArray(parentLocks) ? parentLocks.filter((p) => p?.command === command.command) : [],
      });
      if (child.status !== 0) {
        failures.push({ code: child.status === 1 ? 1 : 2, message: child.stderr.trim() || 'Missing replay verdict' });
        continue;
      }
      requireEvidence(JSON.parse(child.stdout).verified === true, 'Missing replay of scoped transaction proof');
    } catch (error) {
      failures.push({ code: 2, message: command.command + ': ' + error.message });
    }
  }
  if (failures.length)
    throw Object.assign(Error(failures.map((f) => f.message).join('\n')), {
      exitCode: Math.max(...failures.map((f) => f.code)),
    });
}
