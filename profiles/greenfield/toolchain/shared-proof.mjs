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
        s?.runId !== runId ||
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
  expectLookup = true,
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
  if (expectedCount === 0) {
    // Conclusive effects survive an unrelated missing lookup or metadata field.
    for (const e of events) {
      if (
        matches.includes(e) ||
        lookups.includes(e) ||
        (!e.inCallback && ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(e.command))
      )
        continue;
      const site = ownership.sites.find((s) => s.sql === e.sql && e.locations?.includes(s.location));
      if (
        ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(e.command) ||
        (e.command === 'SELECT' && site?.effects.length)
      )
        violation('Unexpected business write during committed attempt recovery');
      else if (!site || e.command !== 'SELECT' || site.effects.length || !(await pureRead(e.sql, catalog)))
        gap('Unclassified operation during committed attempt recovery');
    }
  }
  if (!tx || matches.length !== 1 || (expectLookup && lookups.length !== 1))
    gap('Missing unique claim or locking lookup on ' + branch.id);
  for (const e of [...matches, ...lookups]) {
    const site = e.sql === claim.sql ? claim.site : claim.lookupSite;
    if (!e.locations?.includes(site) || !e.inCallback)
      gap('Missing attempt statement attribution at ' + site);
    observedScope(e, tx, 'read committed', gap, violation);
  }
  if (matches.some((insert) => lookups.some((lookup) => insert.completed >= lookup.dispatch)))
    violation('Attempt claim and lookup executed in the wrong order');
  function expect(actual, expected, field) {
    if (
      typeof actual !== typeof expected ||
      (typeof expected === 'number' && !Number.isSafeInteger(actual))
    )
      gap('Missing ' + field);
    else if (actual !== expected) violation('Unexpected ' + field);
  }
  for (const insert of matches) {
    expect(insert.command, 'INSERT', 'attempt command');
    expect(insert.rowCount, expectedCount, 'claim row count');
    expect(insert.claim?.parameterMatches, true, 'claim key');
    if (
      !Array.isArray(insert.claim?.nullParameters) ||
      !claimPlan.nullTests.every((options) =>
        options.some((p) => p === 'null' || insert.claim.nullParameters.includes(p))
      )
    )
      gap('Unresolved additional unique conflict arbiter');
  }
  for (const lookup of lookups) {
    expect(lookup.command, 'SELECT', 'locking lookup command');
    expect(lookup.rowCount, 1, 'locking lookup count');
    expect(lookup.recovery?.rows, 1, 'number of returned attempts');
    expect(lookup.recovery?.parameterMatches, true, 'locking lookup argument');
    expect(lookup.recovery?.rowMatches, true, 'returned attempt key');
    if (expectedCount === 0)
      for (const name of recovery.terminalColumns)
        expect(lookup.recovery?.terminal?.[name], true, 'locking lookup terminal field ' + name);
  }
}

export function observedScope(event, begin, isolation, gap, violation) {
  if (!event.session || !event.transaction || !event.isolation || !begin?.transaction || !begin?.session)
    gap('Missing observed session, transaction or isolation');
  if (
    event.bypassedRunner ||
    (event.session && begin?.session && event.session !== begin.session) ||
    (event.transaction && begin?.transaction && event.transaction !== begin.transaction) ||
    (event.isolation && event.isolation !== isolation)
  )
    violation('Unexpected participant session, transaction or isolation');
}

export function expiryProof(trace, late, runId, isolation, gap, violation) {
  const events = trace.events ?? [];
  orderedEvents(trace, runId, gap);
  const begin = events.find((e) => e.command === 'BEGIN');
  const end = events.find((e) => ['COMMIT', 'ROLLBACK'].includes(e.command));
  if (
    !begin ||
    !end ||
    begin.completed >= end.dispatch ||
    events.filter((e) => e.command === 'BEGIN').length !== 1 ||
    events.filter((e) => ['COMMIT', 'ROLLBACK'].includes(e.command)).length !== 1
  )
    gap('Missing expiry transaction boundaries');
  if (begin) observedScope(begin, begin, isolation, gap, violation);
  for (const stage of ['during', 'after']) {
    const phase = trace.expiry?.[stage];
    if (!phase || !same(Object.keys(phase).sort(), Object.keys(late).sort()))
      gap('Incomplete expiry inventory for ' + stage);
    for (const op of Object.keys(late)) {
      const probe = phase?.[op];
      if (
        !probe ||
        probe.runId !== runId ||
        probe.stage !== stage ||
        probe.operation !== op ||
        typeof probe.refused !== 'boolean' ||
        !Number.isSafeInteger(probe.start) ||
        !Number.isSafeInteger(probe.end) ||
        probe.end < probe.start ||
        probe.start < 0 ||
        probe.end > events.length ||
        probe.dispatched !== probe.end - probe.start ||
        !begin ||
        !end ||
        (stage === 'during'
          ? probe.start < begin.completed || probe.end >= end.dispatch
          : probe.start < end.completed)
      ) {
        gap('Missing scoped expiry evidence for ' + stage + '/' + op);
        continue;
      }
      if (!probe.refused || probe.dispatched > 0)
        violation('A retained participant was usable after callback return');
    }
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

export function pairOutcome({ trace, mode, first, second, shared, specs, isolation, gap, violation, sameResult = same }) {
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
    const rollback = side === 'first' && mode === 'race-rollback';
    if (!rollback) {
      const expected = side === 'second' && mode === 'race-commit' ? branch.replayResult : branch.result;
      if (!run || !Object.hasOwn(run, 'value')) gap('Missing concurrent public result on ' + side);
      else if (!sameResult(run.value, expected))
        violation('Concurrent command returned the wrong result on ' + side);
    }
    if (run?.failure) gap('Concurrent command failed on ' + side);
    if (!Array.isArray(run?.events)) {
      gap('Missing concurrent command events on ' + side);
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
    if (!tx?.session || !tx.transaction) {
      gap('Missing concurrent transaction identity');
      continue;
    }
    if (!end || !['COMMIT', 'ROLLBACK'].includes(end)) gap('Missing concurrent command completion');
    else if (!(side === 'second' && mode === 'race-commit') && end !== (rollback ? 'ROLLBACK' : 'COMMIT'))
      violation('Concurrent command used an unexpected completion');
    for (const event of run.events.filter((e) => e.inCallback || e === tx || e.bypassedRunner))
      observedScope(event, tx, isolation, gap, violation);
    if (rollback) {
      if (!run.injected) gap('Missing confirmed rollback at claim barrier');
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
          const firstReads = (trace.first?.events ?? []).filter(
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
