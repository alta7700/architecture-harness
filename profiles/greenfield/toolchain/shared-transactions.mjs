import { attemptKey } from './terminal-evidence.mjs';
import {
  orderResolver,
  receiptMatches,
  samePopulation,
  validateReceiptBinding
} from './persisted-receipt.mjs';
import {
  checkAllocationSchedule,
  checkGeneration,
  checkSnapshot,
  inspectReceiptSources,
  terminalComparisons
} from './receipt-provenance.mjs';
import { observedScope, expiryProof } from './shared-proof.mjs';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import { canonicalDigest } from './postgres-schema.mjs';
import { inspectClaim, sharedLock } from './attempt-claim.mjs';
import {
  inside,
  orderedEvents,
  attemptEvidence,
  readerWitness,
  pairOutcome,
  optedIn
} from './shared-proof.mjs';
import { sqlEffects } from './sql-effects.mjs';

function declaration(selector, files, operation) {
  const match = /^([\w./-]+)#([\w$]+)$/.exec(selector);
  if (!match || !Object.hasOwn(files, match[1])) throw Error('Missing production selector ' + selector);
  const [, file, name] = match;
  const src = ts.createSourceFile(file, files[file], ts.ScriptTarget.Latest, true);
  let node = src.statements.find(
    (n) => n.name?.text === name && n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  );
  if (!node) throw Error('Missing exported participant declaration ' + selector);
  if (operation) {
    const matches = [];
    function visit(n) {
      if (ts.isFunctionLike(n) && n.name?.text === operation) matches.push(n);
      ts.forEachChild(n, visit);
    }
    visit(node);
    if (matches.length !== 1) throw Error('Missing uniquely bound public operation ' + operation);
    node = matches[0];
  }
  const line = (n) => src.getLineAndCharacterOfPosition(n).line + 1;
  return {
    file,
    name,
    first: line(node.getStart(src)),
    last: line(node.end),
    start: node.getFullStart(),
    nameEnd: node.name.end
  };
}
export async function inspectCommand(command, recipe, ownership, publicEntries, files) {
  validateReceiptBinding(recipe.shared);
  const inputs = command.participants;
  if (
    !Array.isArray(inputs) ||
    inputs.length < 2 ||
    !inputs.some((p) => p.owner === command.owner && p.access !== 'read') ||
    new Set(inputs.map((p) => p.owner)).size !== inputs.length ||
    new Set(inputs.map((p) => p.operation)).size !== inputs.length ||
    !['read committed', 'repeatable read', 'serializable'].includes(command.isolation)
  ) {
    throw Error('Missing distinct owners, public operations or adopted isolation');
  }
  const specs = inputs.map((p) => {
    const entry = declaration(p.entry, files),
      repository = declaration(p.repository, files);
    if (
      !publicEntries?.[p.owner]?.includes(entry.file) ||
      (p.access === 'read'
        ? !p.reads?.length || p.writes?.length || p.owner === command.owner
        : !p.writes?.length) ||
      (p.access !== undefined && !['read', 'write'].includes(p.access)) ||
      !Array.isArray(recipe.shared.late?.[p.operation])
    )
      throw Error('Incomplete scoped public binding for ' + p.owner);
    if (p.access === 'read') {
      const conflicts = p.reads.map((t) => recipe.shared.conflicts[t]);
      if (conflicts.some((c) => c?.owner !== p.owner || c.operation !== p.operation))
        throw Error('Unbound reader precondition for ' + p.owner);
      const sites = conflicts.map((c, i) =>
        ownership.sites.find(
          (s) =>
            inside(s.location, repository) &&
            s.location === c.site &&
            s.sql === c.at &&
            s.actor === p.owner &&
            s.reads?.includes(p.reads[i])
        )
      );
      if (sites.some((s) => !s)) throw Error('Missing reader SQL site for ' + p.owner);
      return {
        ...p,
        writes: [],
        entry,
        repository,
        publicOperation: declaration(p.entry, files, p.operation),
        sites,
        witnesses: []
      };
    }
    const sites = (ownership.sites ?? []).filter((s) => inside(s.location, repository) && s.effects.length);
    const witnesses = (ownership.witnesses ?? []).filter((w) =>
      sites.some((s) => s.location === w.location)
    );
    if (
      !sites.length ||
      p.writes.some((t) => !witnesses.some((w) => w.table === t)) ||
      witnesses.some((w) => !p.writes.includes(w.table))
    )
      throw Error('Missing write inventory for ' + p.owner);
    const parentOperation = p.owner === command.owner && recipe.shared.parentLock?.operation === p.operation;
    return {
      ...p, entry, repository, sites, witnesses,
      ...(parentOperation ? { publicOperation: declaration(p.entry, files, p.operation) } : {})
    };
  });
  const targets = specs.flatMap((p) => p.writes);
  if (!isDeepStrictEqual([...new Set(targets)].sort(), Object.keys(recipe.shared.observations).sort())) {
    throw Error('A separate observation is required for every shared write target');
  }
  for (const [table, query] of Object.entries(recipe.shared.observations)) {
    const inspected = await sqlEffects(query);
    if (inspected.effects.length || inspected.gaps.length || !inspected.reads.includes(table)) {
      throw Error('Invalid read-only observation for ' + table);
    }
  }
  for (const [id, conflict] of Object.entries(recipe.shared.conflicts ?? {})) {
    const update = await sqlEffects(conflict.sql);
    if (
      specs.some((p) => p.access === 'read' && p.reads.includes(id)) &&
      !(await sharedLock(conflict.at, id))
    )
      throw Error('Missing FOR SHARE on ' + id);
    if (
      update.gaps.length ||
      update.effects.length !== 1 ||
      update.effects[0].table !== id ||
      !specs.some((p) =>
        ownership.sites.some(
          (s) => inside(s.location, p.repository) && s.reads?.includes(id) && s.sql === conflict.at
        )
      )
    )
      throw Error('Missing competing write or command read for ' + id);
  }
  if (
    !Array.isArray(command.preconditions) ||
    !isDeepStrictEqual([...command.preconditions].sort(), Object.keys(recipe.shared.conflicts ?? {}).sort())
  ) {
    throw Error('Every mutable precondition requires a two-session observation');
  }
  const branches = recipe.shared.branches;
  if (
    !Array.isArray(branches) ||
    !branches.length ||
    new Set(branches.map((b) => b.id)).size !== branches.length ||
    !branches.some((b) => b.kind === 'success') ||
    !branches.some((b) => b.kind === 'refusal') ||
    !isDeepStrictEqual(Object.keys(recipe.shared.empty).sort(), [...new Set(targets)].sort())
  )
    throw Error('Missing shared branch outcomes');
  for (const b of branches) {
    if (
      !['success', 'refusal'].includes(b.kind) ||
      !Object.hasOwn(b, 'result') ||
      !Array.isArray(b.arguments) ||
      !Array.isArray(b.participants) ||
      !isDeepStrictEqual(Object.keys(b.state).sort(), Object.keys(recipe.shared.empty).sort()) ||
      b.participants.some((o) => !specs.some((p) => p.owner === o))
    )
      throw Error('Incomplete shared branch ' + b.id);
  }
  for (const b of branches.filter((b) => b.kind === 'success')) {
    if (
      b.participants.some(
        (owner) =>
          specs.find((p) => p.owner === owner).access !== 'read' &&
          !specs
            .find((p) => p.owner === owner)
            .writes.some((t) => !isDeepStrictEqual(recipe.shared.empty[t], b.state[t]))
      )
    )
      throw Error('A successful participant requires an observable committed effect');
  }
  const successes = branches.filter((b) => b.kind === 'success');
  if (
    !inputs.every((p) => successes.some((b) => b.participants.includes(p.owner))) ||
    !Object.hasOwn(recipe.shared, 'unknownResult') ||
    !recipe.shared.recoveryRead
  )
    throw Error('Missing complete success and recovery expectations');
  const recovery = recipe.shared.recovery;
  if (
    !recovery ||
    !Number.isSafeInteger(recovery.argumentIndex) ||
    recovery.argumentIndex < 0 ||
    !Number.isSafeInteger(recovery.parameterIndex) ||
    recovery.parameterIndex < 0 ||
    typeof recovery.rowField !== 'string' ||
    !/^[a-z_][a-z0-9_]*$/.test(recovery.rowField) ||
    !targets.includes(recovery.table)
  ) {
    throw Error('Missing adopted attempt identity and recovery field');
  }
  const lookup = await sqlEffects(recipe.shared.recoveryRead);
  if (!lookup.reads.includes(recovery.table) || lookup.effects.length || lookup.gaps.length) {
    throw Error('Missing authoritative read of the accepted attempt table');
  }
  const committed = recovery.claim ? branches.filter((b) => Object.hasOwn(b, 'replayResult')) : successes;
  if (recovery.claim) {
    const claim = recovery.claim;
    const owner = specs.find((p) => p.owner === claim.owner && p.writes.includes(recovery.table));
    for (const [site, sql] of [
      [claim.site, claim.sql],
      [claim.lookupSite, recipe.shared.recoveryRead]
    ]) {
      if (
        !owner ||
        !ownership.sites.some((s) => s.location === site && s.sql === sql && inside(site, owner.repository))
      )
        throw Error('Unresolved claim or lookup SQL site: ' + site);
    }
    if (
      command.isolation !== 'read committed' ||
      successes.some((b) => !committed.includes(b) || !isDeepStrictEqual(b.result, b.replayResult)) ||
      branches.some((b) => !isDeepStrictEqual(b.state, recipe.shared.empty) && !committed.includes(b))
    )
      throw Error('Missing stable committed branch and replay result');
  }
  const compatible = recipe.shared.compatibleReaders;
  if (specs.some((p) => p.access === 'read')) {
    const branches = [compatible?.first, compatible?.second].map((id) =>
      successes.find((b) => b.id === id)
    );
    if (
      branches.some(
        (b) =>
          !b || !specs.filter((p) => p.access === 'read').every((p) => b.participants.includes(p.owner))
      ) ||
      branches[0].arguments[recovery.argumentIndex] === branches[1].arguments[recovery.argumentIndex] ||
      !compatible.state
    )
      throw Error('Missing distinct compatible reader branches');
  }
  const attempts = [...new Set(committed.map((b) => b.arguments[recovery.argumentIndex]))];
  if (
    !attempts.length ||
    !attempts.every((v) => (typeof v === 'string' && v.length > 0) || Number.isSafeInteger(v))
  ) {
    throw Error('Each recovery probe requires a stable attempt identity');
  }
  for (const field of ['entry', 'adapter', 'transactions']) declaration(command[field], files);
  const useCase = declaration(command.useCase, files);
  if (!publicEntries[command.owner]?.includes(useCase.file)) throw Error('Missing owning public command');
  return { specs, branches, successes, committed, attempts, useCase };
}

export async function verifyShared({
  command,
  recipe,
  ownership,
  publicEntries,
  files,
  run,
  reset,
  read,
  observed,
  gaps,
  blocking,
  coveredSites,
  catalog,
  proofContext,
  captureExpectation,
  inspection
}) {
  const id = command.owner + '.' + command.operation;
  const gap = (reason) => gaps.push({ location: id, reason });
  const violation = (reason) => blocking.push({ location: id, reason });
  for (const w of ownership.witnesses ?? []) {
    if (w.actor && w.owner && w.actor !== w.owner && command.participants?.some((p) => p.owner === w.actor))
      violation('Foreign write at ' + w.location + ' by ' + w.actor + ' in ' + w.table);
  }
  const { specs, branches, successes, committed, attempts, useCase } =
    inspection ?? (await inspectCommand(command, recipe, ownership, publicEntries, files));
  const extended = optedIn(command, recipe);
  const claimPlan = recipe.shared.recovery.claim ? await inspectClaim(recipe.shared, catalog) : null;
  const p = recipe.shared.persistedReceipt;
  const receiptPlan = p ? await inspectReceiptSources(recipe.shared, catalog, ownership) : null;
  if (claimPlan) {
    const recovery = recipe.shared.recovery;
    for (const b of committed) {
      const key = attemptKey(recipe.shared, b);
      const saved = b.state[recovery.table]?.filter((row) => row[recovery.claim.keyColumn] === key);
      if (saved?.length !== 1 || !recovery.terminalColumns.every((k) => Object.hasOwn(saved[0], k)))
        throw Error('Missing independently observable terminal row for ' + b.id);
    }
  }
  for (const p of specs) {
    if (p.access === 'read')
      for (const site of ownership.sites.filter(
        (s) => inside(s.location, p.repository) && s.effects.length
      ))
        violation('Write through read-only repository at ' + site.location);
    for (const s of p.sites) coveredSites.add(s.location);
    if (p.witnesses.some((w) => w.actor !== p.owner || w.owner !== p.owner))
      violation('Foreign write attributed to ' + p.owner);
  }
  const shared = {
    command: id,
    isolation: command.isolation,
    participants: specs.map((p) => ({
      owner: p.owner,
      operation: p.operation,
      writes: p.writes,
      ...(p.access === 'read' ? { access: p.access, reads: p.reads } : {}),
      observations: []
    })),
    preconditions: command.preconditions.map((table) => ({
      table,
      commandFirst: false,
      contenderFirst: false
    })),
    recoveries: [],
    modes: []
  };
  const seenSites = new Set();
  let previousState;
  const sameResult = p ? receiptMatches : isDeepStrictEqual;
  const sameState = p ? samePopulation : isDeepStrictEqual;
  async function check(mode, branch, expectedState, extra = {}) {
    const runId = extended
      ? canonicalDigest({
          version: p ? 3 : 2,
          ...(p ? { schedule: extra.schedule ?? null } : {}),
          proofContext,
          id,
          mode,
          branch: branch.id,
          table: extra.table ?? null,
          fault: extra.faultOwner ?? null
        })
      : undefined;
    const finish = captureExpectation?.({
      runId, branch, second: extra.secondBranch ?? branch, state: expectedState,
      conflictResult: extra.expected?.result
    });
    if (mode === 'fault' && !extra.faultSite) gap('Missing bound rollback site for ' + extra.faultOwner);
    const result = await checkRun(runId, mode, branch, expectedState, extra);
    finish?.();
    return result;
  }
  async function checkRun(runId, mode, branch, expectedState, extra) {
    const beforeFact = p ? read(runId, 'before') : null;
    const before = p ? checkSnapshot(beforeFact, runId, 'before', receiptPlan, gap) : read();
    if (mode !== 'retry' && !sameState(before, recipe.shared.empty)) {
      gap('Missing clean seed for ' + mode);
      if (!p && !captureExpectation) return;
    }
    const result = run({ mode, branch, specs, runId, terminal: claimPlan?.terminal, ...extra });
    const afterFact = p ? read(runId, 'after') : null;
    const after = p
      ? checkSnapshot(afterFact, runId, 'after', receiptPlan, gap, { expectedState, violation })
      : read();
    const previous = previousState;
    previousState = after;
    // A replay's reference comes from the previously committed population.
    const reference = mode === 'retry' && previous ? previous : after;
    const resolver = p && orderResolver(recipe.shared, reference, gap, violation);
    const resolve = (v) => (resolver ? resolver.resolve(v) : v);
    const materialize = (b) => ({ ...b, result: resolve(b.result), replayResult: resolve(b.replayResult) });
    const compareState = (observedState, template) => {
      if (!p) {
        if (!extended) return isDeepStrictEqual(observedState, template);
        const tables = Object.keys(template);
        if (!observedState || typeof observedState !== 'object' ||
            tables.some((t) => !Array.isArray(observedState[t])))
          gap('Missing independently observed table state for ' + mode);
        return Object.keys(observedState ?? {}).every((t) => tables.includes(t)) &&
          tables.every((t) => !Array.isArray(observedState?.[t]) || isDeepStrictEqual(observedState[t], template[t]));
      }
      // checkSnapshot reports unavailable tables as gaps. Compare every
      // complete table so other confirmed violations survive that gap.
      return Object.keys(observedState).every((table) =>
        samePopulation({ [table]: observedState[table] }, { [table]: resolve(template[table]) })
      );
    };
    observed.push({
      command: id,
      mode,
      branch: branch.id,
      ...(extra.faultOwner ? { faultOwner: extra.faultOwner } : {}),
      ...(extra.table ? { table: extra.table } : {}),
      ...(p
        ? {
            snapshots: { before: beforeFact, after: afterFact },
            ...(extra.schedule ? { schedule: extra.schedule } : {})
          }
        : {}),
      before: p ? beforeFact?.tables : before,
      after: p ? afterFact?.tables : after,
      trace: result
    });
    shared.modes.push({
      mode,
      branch: branch.id,
      ...(extra.faultOwner ? { faultOwner: extra.faultOwner } : {}),
      ...(extra.table ? { table: extra.table } : {})
    });
    // A worker can record completed statements and then fail before the next
    // required observation. Keep those findings alongside the coverage gap.
    function attributable(trace, identity) {
      return (Array.isArray(trace?.events) ? trace.events : []).filter(
        (e) => e?.runId === identity && typeof e.command === 'string' && Array.isArray(e.locations)
      );
    }
    const pair = ['race-commit', 'race-rollback', 'compatible-readers'].includes(mode);
    const branchFor = (side) => (side === 'second' ? (extra.secondBranch ?? branch) : branch);
    async function checkAttempt(events, side) {
      if (pair && !side) return;
      const subject = branchFor(side);
      if (p) {
        const needsOrder = expectedState[p.table]?.some((row) => row[p.number]?.$order === subject.id);
        const replay = mode === 'retry' || (mode === 'race-commit' && side === 'second');
        const rollback =
          (mode === 'race-rollback' && side === 'first') ||
          ['fault', 'before-commit', 'late'].includes(mode);
        const row = needsOrder && !rollback && resolver.find(subject.id);
        checkGeneration(events, receiptPlan, p, row, needsOrder && !rollback && !replay, gap, violation);
        if (replay) {
          const key = attemptKey(recipe.shared, subject);
          const rec = recipe.shared.recovery;
          const saved = reference[rec.table]?.find((r) => r[rec.claim.keyColumn] === key);
          events = events.map((e) => {
            if (e.sql !== recipe.shared.recoveryRead || !e.recovery) return e;
            const terminal = terminalComparisons(claimPlan.terminal, e.recovery.stored, saved);
            return { ...e, recovery: { ...e.recovery, terminal } };
          });
        }
      }
      if (!claimPlan) return;
      if (!pair && mode !== 'retry' && !(mode === 'branch' && committed.some((b) => b.id === subject.id)))
        return;
      const retry = mode === 'retry' || (mode === 'race-commit' && side === 'second');
      await attemptEvidence({
        events,
        branch: subject,
        expectedCount: retry ? 0 : 1,
        expectLookup: !(mode === 'race-rollback' && side === 'first'),
        shared: recipe.shared,
        claimPlan,
        catalog,
        ownership,
        gap,
        violation
      });
    }
    async function partial(trace, identity, side) {
      const events = attributable(trace, identity);
      const begin = events.find((e) => e.command === 'BEGIN');
      for (const e of events) {
        if (e.inCallback || e.bypassedRunner || e === begin)
          observedScope(e, begin, command.isolation, gap, violation);
        if (
          (['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(e.command) ||
            (e.command === 'SELECT' &&
              ownership.sites.some(
                (s) => e.locations.includes(s.location) && s.sql === e.sql && s.effects.length
              ))) &&
          specs.some((p) => p.access === 'read' && e.locations.some((l) => inside(l, p.publicOperation)))
        )
          violation('Write dispatched by read-only port');
      }
      if (Object.hasOwn(trace ?? {}, 'value')) {
        const subject = branchFor(side);
        let response = extra.expected?.result;
        if (mode === 'retry' || (mode === 'race-commit' && side === 'second'))
          response = claimPlan ? subject.replayResult : subject.result;
        else if (mode === 'branch' || (side && !(mode === 'race-rollback' && side === 'first')))
          response = subject.result;
        else if (mode === 'lost-commit') response = recipe.shared.unknownResult;
        if (response !== undefined && !sameResult(trace.value, resolve(response)))
          violation('Unexpected public result in incomplete ' + mode);
      }
      await checkAttempt(events, side);
    }
    if (
      mode === 'retry' &&
      (p ? !previous || !sameState(before, previous) : !isDeepStrictEqual(before, expectedState))
    )
      gap('Missing independently observed committed state before retry');
    function changedObservedTables(left, right) {
      return Object.keys(left ?? {}).some(
        (table) =>
          Object.hasOwn(right, table) &&
          !samePopulation({ [table]: left[table] }, { [table]: right[table] })
      );
    }
    if (p && mode === 'retry') {
      if (changedObservedTables(previous, after) || changedObservedTables(before, after))
        violation('Retry changed the original committed population');
      if (
        extra.priorReceipt !== undefined &&
        Object.hasOwn(result, 'value') &&
        !isDeepStrictEqual(result.value, extra.priorReceipt)
      )
        violation('Retry changed the original public receipt');
    }
    if (result.failure) {
      if (
        (['fault', 'before-commit', 'late'].includes(mode) && !compareState(after, expectedState)) ||
        (mode === 'retry' && (p ? changedObservedTables(before, after) : !compareState(after, expectedState)))
      )
        violation(mode + ' persisted an unexpected branch outcome');
      if (extended) {
        await partial(result, runId);
        for (const side of ['first', 'second'])
          if (result[side]) await partial(result[side], runId + '/' + side, side);
      }
      gap(mode + ': ' + result.failure);
      return;
    }
    if (!compareState(after, expectedState)) violation(mode + ' persisted an unexpected branch outcome');
    if (pair) {
      const scoped = { ...result };
      for (const side of ['first', 'second']) {
        const run = result[side];
        const identity = runId + '/' + side;
        const events = attributable(run, identity);
        scoped[side] = { ...run, events };
        if (!orderedEvents(run ?? {}, identity, gap) || run?.failure) await partial(run, identity, side);
        else await checkAttempt(events, side);
      }
      if (p && mode === 'compatible-readers')
        checkAllocationSchedule(scoped, p, runId, extra.schedule, gap);
      const scored = (b) => (p ? materialize(b) : b);
      pairOutcome({
        trace: scoped,
        sameResult,
        mode,
        first: scored(branch),
        isolation: command.isolation,
        second: scored(branchFor('second')),
        shared: recipe.shared,
        specs,
        gap,
        violation
      });
      return result;
    }
    if (mode === 'late') {
      if (extended) {
        expiryProof(result, recipe.shared.late, runId, command.isolation, gap, violation);
        return;
      }
      if (
        !result.expiry ||
        !['during', 'after'].every((k) =>
          Object.keys(recipe.shared.late).every(
            (op) => result.expiry[k]?.[op]?.refused && result.expiry[k][op].dispatched === 0
          )
        )
      ) {
        if (result.expiry?.during && result.expiry?.after)
          violation('A retained participant was usable after callback return');
        else gap('Missing participant expiry evidence during completion');
      }
      return;
    }
    const statements = result.events;
    if (extended && !orderedEvents(result, runId, gap)) {
      await partial(result, runId);
      return;
    }
    const begin = statements.find((s) => s.command === 'BEGIN');
    if (!begin?.transaction || !begin.session) {
      if (extended) await partial(result, runId);
      gap('Missing observed active transaction for ' + mode);
      return;
    }
    await checkAttempt(statements);
    if (extended) {
      for (const p of specs.filter((p) => p.access === 'read')) {
        for (const event of statements.filter((s) =>
          s.locations.some((l) => inside(l, p.publicOperation))
        )) {
          const sites = ownership.sites.filter(
            (s) => event.locations.includes(s.location) && s.sql === event.sql
          );
          if (
            sites.some((s) => s.effects.length) ||
            ['UPDATE', 'INSERT', 'MERGE', 'DELETE'].includes(event.command)
          )
            violation('Write dispatched by read-only port ' + p.owner + '.' + p.operation);
          else if (!sites.length || event.command !== 'SELECT')
            gap('Unresolved effects in reader ' + p.owner);
        }
      }
      if (
        statements.filter((e) => e.command === 'BEGIN').length !== 1 ||
        statements.filter((e) => ['COMMIT', 'ROLLBACK'].includes(e.command)).length !== 1 ||
        !['COMMIT', 'ROLLBACK'].includes(statements.at(-1)?.command)
      )
        gap('Missing transaction completion in ' + mode);
    }
    if (mode === 'branch' && !statements.some((s) => s.locations.some((l) => inside(l, useCase))))
      gap('Unobserved owning public command');
    if (extended) {
      for (const e of statements.filter((s) => s.inCallback || s === begin || s.bypassedRunner))
        observedScope(e, begin, command.isolation, gap, violation);
      if (statements.some((s) => s.inCallback && ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(s.command)))
        violation('Unexpected transaction boundary in ' + mode);
    } else if (
      begin.isolation !== command.isolation ||
      statements.some((s) => s.bypassedRunner) ||
      statements.some(
        (s) =>
          s.inCallback &&
          (s.transaction !== begin.transaction ||
            s.session !== begin.session ||
            s.isolation !== command.isolation ||
            ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(s.command))
      )
    )
      violation('Unexpected participant session, transaction or isolation in ' + mode);
    function publicResult(expected, reason) {
      if (p && !Object.hasOwn(result, 'value')) gap('Missing public response in ' + mode);
      else if (!sameResult(result.value, resolve(expected))) violation(reason);
    }
    if (mode === 'branch') {
      publicResult(branch.result, 'Unexpected public result for ' + branch.id);
      for (const owner of branch.participants) {
        const p = specs.find((p) => p.owner === owner);
        const traced = p.sites.filter((site) =>
          statements.some(
            (s) =>
              s.sql === site.sql &&
              s.locations.includes(site.location) &&
              s.locations.some((l) => inside(l, p.entry))
          )
        );
        const reached = traced.filter((site) =>
          statements.some(
            (s) =>
              s.inCallback &&
              s.sql === site.sql &&
              s.locations.includes(site.location) &&
              s.locations.some((l) => inside(l, p.entry)) &&
              !s.bypassedRunner &&
              s.transaction === begin.transaction &&
              s.session === begin.session
          )
        );
        if (
          p.access === 'read' &&
          !p.reads.every((t) =>
            statements.some((s) => readerWitness(s, recipe.shared.conflicts[t], p, begin))
          )
        )
          gap('Missing invoked read-only port or lock on ' + p.owner);
        if (!traced.length) gap('Unobserved scoped public operation for ' + p.owner + ' in ' + branch.id);
        for (const site of traced) seenSites.add(site.location);
        shared.participants
          .find((v) => v.owner === owner)
          .observations.push({
            branch: branch.id,
            sites: reached.map((site) => site.location),
            targets: [
              ...new Set(
                p.witnesses
                  .filter((w) => reached.some((s) => s.location === w.location))
                  .map((w) => w.table)
              )
            ].sort(),
            isolation: begin.isolation,
            sameTransaction: reached.length > 0
          });
      }
      for (const p of specs.filter((p) => !branch.participants.includes(p.owner))) {
        if (
          p.sites.some((site) =>
            statements.some((s) => s.sql === site.sql && s.locations.includes(site.location))
          )
        ) {
          violation('Unexpected participation by ' + p.owner + ' on ' + branch.id);
        }
      }
    } else if (mode === 'fault' || mode === 'before-commit') {
      if (extended) {
        const end = statements.at(-1)?.command;
        if (end === 'COMMIT') violation('Staged fault committed the transaction');
        if (end !== 'ROLLBACK') gap('Missing rollback after staged fault');
        if (extra.faultSite) {
          const owner = specs.find((p) => p.owner === extra.faultOwner);
          const reached = statements.filter(
            (s) =>
              s.sql === extra.faultSite.sql &&
              s.locations.includes(extra.faultSite.location) &&
              (owner.access !== 'read' || s.locations.some((l) => inside(l, owner.publicOperation))) &&
              s.inCallback &&
              s.session === begin.session &&
              s.transaction === begin.transaction
          );
          const last = reached.at(-1);
          if (
            reached.length !== extra.occurrence ||
            last?.fault?.occurrence !== extra.occurrence ||
            last?.fault?.location !== extra.faultSite.location ||
            last.dispatch !== statements.at(-2)?.dispatch
          )
            gap('Missing staged rollback at the bound SQL site for ' + extra.faultOwner);
        }
      }
      if (!result.injected) gap('Missing staged fault ' + (extra.faultOwner ?? mode));
    } else if (mode === 'lost-commit') {
      if (extended && statements.at(-1)?.command !== 'COMMIT')
        gap('Missing observed COMMIT before lost reply');
      if (!result.injected || !result.committed) gap('Missing recorded commit before lost acknowledgement');
      else publicResult(recipe.shared.unknownResult, 'Lost commit reply reported a definitive outcome');
    } else if (mode === 'retry') {
      publicResult(claimPlan ? branch.replayResult : branch.result, 'Recovery returned the wrong outcome');
      const readIndex = statements.findIndex(
        (s) =>
          s.sql === recipe.shared.recoveryRead &&
          s.recovery &&
          s.inCallback &&
          s.session === begin.session &&
          s.transaction === begin.transaction
      );
      if (readIndex < 0) {
        gap('No observed authoritative attempt lookup during recovery');
      } else {
        const { parameterMatches, rowMatches, rows } = statements[readIndex].recovery;
        const beforeWrites = !statements
          .slice(0, readIndex)
          .some(
            (s) =>
              !(claimPlan && s.sql === recipe.shared.recovery.claim.sql && s.rowCount === 0) &&
              (['INSERT', 'UPDATE', 'DELETE'].includes(s.command) ||
                ownership.sites.some((site) => site.sql === s.sql && site.effects.length))
          );
        const identity = branch.arguments[recipe.shared.recovery.argumentIndex];
        shared.recoveries.push({
          branch: branch.id,
          attempt: 'attempt-' + (attempts.indexOf(identity) + 1),
          parameterMatches,
          rowMatches,
          rows,
          beforeWrites
        });
        if (!claimPlan && (!parameterMatches || !rowMatches || rows !== 1))
          violation('Recovery lookup did not identify this committed attempt');
        if (!claimPlan && !beforeWrites) violation('A write preceded the authoritative attempt lookup');
      }
    } else if (mode.startsWith('conflict-')) {
      shared.preconditions.find((p) => p.table === extra.table)[mode.slice('conflict-'.length)] =
        result.waited === true;
      const reads = ownership.sites.filter(
        (s) => s.sql === extra.conflict.at && s.reads?.includes(extra.table)
      );
      const actualRead = statements.some(
        (s) =>
          s.sql === extra.conflict.at &&
          s.inCallback &&
          reads.some((site) => s.locations.includes(site.location)) &&
          s.transaction === begin.transaction &&
          s.session === begin.session
      );
      const reader = specs.find((p) => p.access === 'read' && p.reads.includes(extra.table));
      if (reader) {
        const event = statements.find((s) => readerWitness(s, extra.conflict, reader, begin));
        const lock = result.blocker;
        const holderKey = mode === 'conflict-commandFirst' ? 'holder' : 'blocked';
        if (
          !event ||
          !lock ||
          lock.dispatch !== event.dispatch ||
          lock[holderKey] !== begin.session ||
          !lock.blocked ||
          !lock.holder ||
          lock.blocked === lock.holder
        )
          gap('Missing observed lock holder and waiter at ' + extra.conflict.site);
      }
      if (!result.waited || !actualRead) gap('Missing blocking relationship for ' + extra.table);
      publicResult(extra.expected.result, 'Unexpected contender ordering result for ' + extra.table);
    }
  }
  for (const branch of branches) {
    reset();
    await check('branch', branch, branch.state);
  }
  for (const site of specs.flatMap((p) => p.sites))
    if (!seenSites.has(site.location)) gap('Unobserved participant write at ' + site.location);
  for (const successful of successes) {
    for (const p of specs.filter((p) => successful.participants.includes(p.owner))) {
      const success = observed.find(
        (o) => o.command === id && o.mode === 'branch' && o.branch === successful.id
      );
      const events = success?.trace?.events;
      const writes = Array.isArray(events) ? events.flatMap((q) =>
        p.sites.filter((s) => s.sql === q?.sql && Array.isArray(q.locations) && q.locations.includes(s.location))
      ) : [];
      const last = writes.at(-1);
      if (!last) {
        gap('No observed last participant write for ' + p.owner);
        // Replay still knows this coordinate from the approved participant
        // list. Its rollback proof cannot be completed without the source site.
        if (extended && !p && captureExpectation) {
          reset();
          await check('fault', successful, recipe.shared.empty, { faultOwner: p.owner });
        }
        continue;
      }
      reset();
      await check('fault', successful, recipe.shared.empty, {
        faultOwner: p.owner,
        faultSite: last,
        occurrence: writes.filter((s) => s.sql === last.sql && s.location === last.location).length
      });
    }
    reset();
    await check('before-commit', successful, recipe.shared.empty);
    reset();
    await check('lost-commit', successful, successful.state);
    await check('retry', successful, successful.state);
  }
  if (claimPlan)
    for (const b of committed) {
      if (!successes.some((s) => s.id === b.id)) {
        reset();
        await check('lost-commit', b, b.state);
        await check('retry', b, b.state);
      }
      for (const mode of ['race-commit', 'race-rollback']) {
        reset();
        await check(mode, b, b.state);
      }
    }
  if (specs.some((p) => p.access === 'read')) {
    const pair = recipe.shared.compatibleReaders;
    reset();
    const first = branches.find((b) => b.id === pair.first);
    const second = branches.find((b) => b.id === pair.second);
    if (p) {
      for (const schedule of ['AB', 'BA']) {
        reset();
        const pairRun = await check('compatible-readers', first, pair.state, {
          secondBranch: second,
          schedule
        });
        for (const [subject, side] of [
          [first, 'first'],
          [second, 'second']
        ])
          await check('retry', subject, pair.state, { schedule, priorReceipt: pairRun?.[side]?.value });
      }
    } else await check('compatible-readers', first, pair.state, { secondBranch: second });
  }
  reset();
  await check('late', successes[0], recipe.shared.empty);
  for (const [table, conflict] of Object.entries(recipe.shared.conflicts ?? {})) {
    const successful = conflict.branch ? successes.find((b) => b.id === conflict.branch) : successes[0];
    if (!successful) throw Error('Missing success branch for precondition ' + table);
    for (const order of ['commandFirst', 'contenderFirst']) {
      const expected = conflict[order];
      if (!expected || !Object.hasOwn(expected, 'result') || !Object.hasOwn(expected, 'state'))
        throw Error('Missing conflict outcome for ' + order);
      reset();
      await check('conflict-' + order, successful, expected.state, { table, conflict, expected });
    }
  }
  return shared;
}
