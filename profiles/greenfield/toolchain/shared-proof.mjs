import { isDeepStrictEqual as same } from 'node:util';
import { pureRead } from './attempt-claim.mjs';

export const optedIn = (command, recipe) =>
  command.participants?.some((p) => p.access === 'read') || Boolean(recipe.shared?.recovery?.claim);

export function inside(location, decl) {
  const [file, line] = location.split(':');
  return file === decl.file && Number(line) >= decl.first && Number(line) <= decl.last;
}

export function orderedEvents(trace, runId, gap) {
  const events = trace.events;
  if (
    !Array.isArray(events) ||
    !events.length ||
    events.some(
      (s, i) =>
        s.runId !== runId ||
        s.dispatch !== i + 1 ||
        s.completed !== i + 1 ||
        typeof s.command !== 'string' ||
        !Array.isArray(s.locations)
    )
  ) {
    gap('Missing, reordered or mismatched statement evidence');
    return false;
  }
  return true;
}

export async function attemptEvidence({
  events,
  branch,
  expectedCount,
  shared,
  claimPlan,
  catalog,
  ownership,
  gap,
  violation
}) {
  const { recovery } = shared,
    { claim } = recovery;
  const tx = events.find((e) => e.command === 'BEGIN');
  const matches = events.filter((s) => s.sql === claim.sql);
  const lookups = events.filter((s) => s.sql === shared.recoveryRead);
  if (!tx || matches.length !== 1 || lookups.length !== 1) {
    gap('Missing unique claim or locking lookup on ' + branch.id);
    return;
  }
  const [insert] = matches,
    [lookup] = lookups;
  for (const [e, site] of [
    [insert, claim.site],
    [lookup, claim.lookupSite]
  ]) {
    if (!e.locations.includes(site) || !e.inCallback || !e.transaction || !e.session)
      gap('Missing attempt statement attribution at ' + site);
    else if (
      e.session !== tx.session ||
      e.transaction !== tx.transaction ||
      e.bypassedRunner ||
      e.isolation !== 'read committed'
    )
      violation('Attempt statement escaped its transaction at ' + site);
  }
  if (insert.completed >= lookup.dispatch || insert.command !== 'INSERT' || lookup.command !== 'SELECT')
    violation('Attempt claim and lookup executed in the wrong order');
  if (
    !Number.isSafeInteger(insert.rowCount) ||
    !insert.claim ||
    typeof insert.claim.parameterMatches !== 'boolean' ||
    !Array.isArray(insert.claim.nullParameters) ||
    typeof lookup.recovery?.parameterMatches !== 'boolean' ||
    typeof lookup.recovery?.rowMatches !== 'boolean' ||
    !Number.isSafeInteger(lookup.recovery?.rows) ||
    !Number.isSafeInteger(lookup.rowCount)
  )
    gap('Missing attempt identity, row count or bound input');
  else {
    if (
      insert.rowCount !== expectedCount ||
      !insert.claim.parameterMatches ||
      !lookup.recovery.parameterMatches ||
      !lookup.recovery.rowMatches ||
      lookup.recovery.rows !== 1 ||
      lookup.rowCount !== 1
    )
      violation('Attempt claim or locking lookup returned the wrong count or identity');
    if (
      !claimPlan.nullTests.every((options) =>
        options.some((p) => p === 'null' || insert.claim.nullParameters.includes(p))
      )
    )
      gap('Unresolved additional unique conflict arbiter');
  }
  if (expectedCount !== 0) return;
  const terminal = lookup.recovery?.terminal;
  if (
    !terminal ||
    !same(Object.keys(terminal).sort(), [...recovery.terminalColumns].sort()) ||
    !Object.values(terminal).every((v) => typeof v === 'boolean')
  )
    gap('Missing bound terminal row evidence');
  else if (Object.values(terminal).some((v) => !v))
    violation('Locking lookup returned the wrong terminal state');
  for (const e of events) {
    if (
      [insert, lookup].includes(e) ||
      (!e.inCallback && ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(e.command))
    )
      continue;
    const site = ownership.sites.find((s) => s.sql === e.sql && e.locations.includes(s.location));
    if (site?.effects.length || ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(e.command))
      violation('Unexpected business write during committed attempt recovery');
    else if (!site || e.command !== 'SELECT' || !(await pureRead(e.sql, catalog)))
      gap('Unclassified operation during committed attempt recovery');
  }
}

export function readerWitness(event, binding, participant, begin) {
  return (
    event.sql === binding.at &&
    event.command === 'SELECT' &&
    event.rowCount > 0 &&
    event.locations.includes(binding.site) &&
    event.locations.some((l) => inside(l, participant.publicOperation)) &&
    event.inCallback &&
    !event.bypassedRunner &&
    event.transaction === begin.transaction &&
    event.session === begin.session &&
    event.isolation === begin.isolation
  );
}

export function pairOutcome({ trace, mode, first, second, shared, specs, gap, violation }) {
  const isReaders = mode === 'compatible-readers';
  const binding = isReaders
    ? Object.values(shared.conflicts).findLast((c) => c.owner && c.site)
    : shared.recovery.claim;
  if (
    !trace.pair?.separateBackends ||
    (!isReaders && trace.pair.site !== binding.site) ||
    trace.pair.firstStage !== 'after' ||
    trace.pair.secondStage !== (isReaders ? 'after' : 'before') ||
    (!isReaders && trace.pair.waited !== true)
  )
    gap('Missing concurrent backend and barrier evidence for ' + mode);
  const firstSession = trace.pair?.firstBarrier?.session,
    secondSession = trace.pair?.secondBarrier?.session;
  if (
    !firstSession ||
    !secondSession ||
    firstSession === secondSession ||
    (!isReaders &&
      !trace.pair?.blockers?.some(
        (row) =>
          row.blocked === secondSession &&
          row.holder === firstSession &&
          row.dispatch === trace.pair.secondBarrier.dispatch
      ))
  )
    gap('Missing observed pair holder and waiter identities');
  if (
    trace.first?.events?.find((e) => e.command === 'BEGIN')?.transaction ===
    trace.second?.events?.find((e) => e.command === 'BEGIN')?.transaction
  )
    gap('Missing distinct concurrent transactions');
  for (const [side, branch] of [
    ['first', first],
    ['second', second]
  ]) {
    const run = trace[side];
    if (!run?.events || run.failure) {
      gap('Missing concurrent command result on ' + side);
      continue;
    }
    const tx = run.events.find((e) => e.command === 'BEGIN');
    const at = trace.pair?.[side + 'Barrier'];
    const barrier = run.events.find((e) => e.dispatch === at?.dispatch && e.locations.includes(at?.site));
    if (
      !barrier ||
      !barrier.inCallback ||
      barrier.session !== at.session ||
      barrier.session !== tx?.session ||
      (!isReaders && (barrier.sql !== binding.sql || at.site !== binding.site))
    )
      gap('Missing bound barrier statement for ' + side);
    const end = run.events.at(-1)?.command;
    const rollback = side === 'first' && mode === 'race-rollback';
    if (!tx?.session || !tx.transaction) {
      gap('Missing concurrent transaction identity');
      continue;
    }
    if (
      end !== (rollback ? 'ROLLBACK' : 'COMMIT') ||
      tx.isolation !== 'read committed' ||
      run.events.some(
        (s) =>
          s.bypassedRunner ||
          (s.inCallback && (s.transaction !== tx.transaction || s.session !== tx.session))
      )
    )
      violation('Concurrent command used an unexpected transaction or completion');
    if (rollback) {
      if (!run.injected) gap('Missing confirmed rollback at claim barrier');
    } else {
      const expected = side === 'second' && mode === 'race-commit' ? branch.replayResult : branch.result;
      if (!same(run.value, expected)) violation('Concurrent command returned the wrong result on ' + side);
    }
    if (isReaders)
      for (const c of Object.values(shared.conflicts).filter((c) => c.owner && c.site)) {
        const p = specs.find((p) => p.access === 'read' && p.owner === c.owner);
        const reached = run.events.filter((e) => p && readerWitness(e, c, p, tx));
        if (
          !reached.some((e) => e.completed <= at?.dispatch) ||
          reached.some((e) => !Number.isSafeInteger(e.selection))
        )
          gap('Missing simultaneous read at ' + c.site);
        if (side === 'second') {
          const firstReads = trace.first.events.filter(
            (e) => e.sql === c.at && e.locations.includes(c.site)
          );
          if (
            !same(
              firstReads.map((e) => e.selection),
              reached.map((e) => e.selection)
            )
          )
            gap('Readers did not lock the same bound selection at ' + c.site);
        }
      }
  }
}
