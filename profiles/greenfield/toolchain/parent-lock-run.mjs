import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import { parse } from 'libpg-query';
import { pureRead } from './attempt-claim.mjs';
import { canonicalDigest as digest } from './postgres-schema.mjs';
import { orderedEvents, observedScope, inside } from './shared-proof.mjs';

const token = /^[a-f0-9]{64}$/;
function identifier(name) {
  if (typeof name !== 'string' || name.includes('\0')) throw Error('Invalid parent identifier');
  return '"' + name.replaceAll('"', '""') + '"';
}
const literal = (value) => "E'" + String(value).replaceAll('\\', '\\\\').replaceAll("'", "''") + "'";
const relation = (name) => name.split('.').map(identifier).join('.');
const commandId = (command) => command.owner + '.' + command.operation;

function scope(inputs, coordinate) {
  const { command, recipe, proofContext, plan } = inputs;
  return digest({
    version: 2,
    protocol: 'parent-lock',
    command,
    recipe,
    columns: plan.columns,
    proofContext,
    coordinate
  });
}

function collect(fn) {
  try {
    return fn();
  } catch {
    // Infrastructure failures can include a connection string or PostgreSQL row.
    return null;
  }
}
function seal(facts, runId, stage, plan, schema) {
  const receipt = {
    runId,
    stage,
    schema,
    subject: digest({
      table: plan.table,
      keyColumn: plan.keyColumn,
      value: plan.value,
      columns: plan.columns
    }),
    facts
  };
  return { ...receipt, digest: digest(receipt) };
}

// These two observers run in host-controlled psql connections. The command
// workers receive only the ordinary probe password.
function snapshot(observer, plan) {
  const table = relation(plan.table),
    key = identifier(plan.keyColumn);
  const fields = plan.columns.map((c) => identifier(c.name)).join(', ');
  const rowDigest =
    'pg_catalog.encode(pg_catalog.sha256(pg_catalog.record_send(ROW(' + fields + "))), 'hex')";
  const select = [
    "SELECT pg_catalog.json_build_object('role', current_user, 'readOnly', current_setting('transaction_read_only'),",
    "'count', count(*), 'keyMatches', bool_and(" + key + ' = $1),',
    "'keyDigest', min(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(" +
      key +
      "::text,'UTF8')),'hex')),",
    "'rowDigest', min(" + rowDigest + ')) FROM ' + table + ' WHERE ' + key + ' = $1'
  ].join(' ');
  return JSON.parse(
    observer(
      'PREPARE parent_snapshot AS ' + select + '; EXECUTE parent_snapshot(' + literal(plan.value) + ')'
    )
  );
}

function necessity(sql, plan) {
  const table = relation(plan.table),
    column = identifier(plan.keyColumn);
  const call = 'EXECUTE parent_acl_query(' + literal(plan.value) + ')';
  // Read the command tag through SQLSTATE, separately requiring one row whose
  // key matches after the grant. Roll all temporary grant changes back.
  function attempt(stage) {
    const body =
      'DECLARE observed record; code text; BEGIN BEGIN EXECUTE ' +
      literal(call) +
      ' INTO STRICT observed; code := CASE WHEN observed.' +
      column +
      '::text = ' +
      literal(plan.value) +
      " THEN '00000' ELSE 'wrong-key' END; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END; " +
      "PERFORM pg_catalog.set_config('harness.parent_" +
      stage +
      "', pg_catalog.json_build_object('role', current_user, 'code', code)::text, true); END";
    return ['SET LOCAL ROLE probe', 'DO ' + literal(body), 'RESET ROLE'].join(';');
  }
  return JSON.parse(
    sql(
      [
        'BEGIN',
        'PREPARE parent_acl_query AS ' + plan.sql,
        attempt('initial'),
        'REVOKE UPDATE (' + column + ') ON ' + table + ' FROM probe',
        attempt('withheld'),
        'GRANT UPDATE (' + column + ') ON ' + table + ' TO probe',
        attempt('restored'),
        "SELECT pg_catalog.json_build_object('initial',current_setting('harness.parent_initial')::json, 'withheld', current_setting('harness.parent_withheld')::json, 'restored', current_setting('harness.parent_restored')::json)",
        'ROLLBACK'
      ].join(';')
    )
  );
}

function branches(recipe, plan, order) {
  const ids = order === 'AB' ? [plan.first, plan.second] : [plan.second, plan.first];
  return ids.map((id) => recipe.shared.branches.find((branch) => branch.id === id));
}

export function captureParentLock(inputs) {
  const { command, recipe, plan, reset, read, run, sql, observer, proofContext } = inputs;
  const output = { command: commandId(command), acl: null, trials: [] };
  reset();
  output.acl = seal(
    collect(() => necessity(sql, plan)),
    scope(inputs, 'acl'),
    'acl',
    plan,
    proofContext.schema
  );
  for (const order of ['AB', 'BA']) {
    reset();
    const runId = scope(inputs, order);
    const [branch, secondBranch] = branches(recipe, plan, order);
    const parent = {};
    const observe = (stage) =>
      seal(
        collect(() => snapshot(observer, plan)),
        runId,
        stage,
        plan,
        proofContext.schema
      );
    const before = collect(read);
    parent.before = observe('before');
    const trace = collect(() =>
      run({
        mode: 'parent-lock',
        runId,
        branch,
        secondBranch,
        parentTrial: {
          table: plan.table,
          site: plan.site,
          sql: plan.sql,
          value: plan.value,
          parameterIndex: plan.parameterIndex,
          keyColumn: plan.keyColumn
        }
      })
    );
    parent.after = observe('after');
    const after = collect(read);
    output.trials.push({
      order,
      runId,
      first: branch.id,
      second: secondBranch.id,
      before,
      after,
      parent,
      trace
    });
  }
  return output;
}

// If an earlier operation could have locked the same row itself, observing
// these two PIDs is insufficient to identify their conflicting statements.
async function safeBefore(event, plan, recipe, catalog) {
  if (event.command !== 'SELECT' || !event.inCallback || !(await pureRead(event.sql, catalog))) return false;
  const select = (await parse(event.sql)).stmts[0].stmt.SelectStmt;
  if (!select.lockingClause?.length) return true;
  const target = select.fromClause[0].RangeVar;
  const table = target.schemaname + '.' + target.relname;
  const reader = recipe.shared.conflicts[table];
  return (
    table !== plan.table &&
    reader?.at === event.sql &&
    event.locations.includes(reader.site) &&
    select.lockingClause.length === 1 &&
    select.lockingClause[0].LockingClause.strength === 'LCS_FORSHARE'
  );
}

export async function replayParentLock(inputs) {
  const { plan, command, recipe, catalog, proofContext, evidence } = inputs;
  const gaps = [],
    blocking = [];
  const gap = (text) => {
    if (!gaps.includes(text)) gaps.push(text);
  };
  const violation = (text) => {
    if (!blocking.includes(text)) blocking.push(text);
  };
  const stable = structuredClone(evidence ?? null);
  const result = { gaps, blocking, stable };
  if (evidence?.command !== commandId(command)) {
    gap('Missing parent-lock evidence for this command');
    return result;
  }

  function verifiedReceipt(receipt, normalized, runId, stage, coordinate) {
    if (!receipt || !normalized) {
      gap('Missing parent observation at ' + coordinate + '/' + stage);
      return;
    }
    const expected = seal(receipt.facts, runId, stage, plan, proofContext.schema);
    if (!same(receipt, expected)) {
      gap('Unattributed parent observation at ' + coordinate + '/' + stage);
      return;
    }
    // The full checked originals remain in the report. Compare only the
    // revision-specific reference and its dependent digest in this copy.
    Object.assign(normalized, seal(receipt.facts, coordinate, stage, plan, proofContext.schema));
    return receipt.facts;
  }
  const acl = verifiedReceipt(evidence.acl, stable.acl, scope(inputs, 'acl'), 'acl', 'acl');
  if (
    acl?.initial?.role !== 'probe' ||
    acl.initial.code !== '00000' ||
    acl?.withheld?.role !== 'probe' ||
    acl?.withheld?.code !== '42501' ||
    acl?.restored?.role !== 'probe' ||
    acl?.restored?.code !== '00000'
  ) {
    gap('Missing necessity control for the reviewed parent column grant');
  }

  function matchState(state, expected, clean, order) {
    if (
      !state ||
      typeof state !== 'object' ||
      !same(Object.keys(state).sort(), Object.keys(expected).sort())
    ) {
      gap('Incomplete independent business state for parent trial ' + order);
    }
    for (const [table, rows] of Object.entries(expected)) {
      if (!Array.isArray(state?.[table])) gap('Missing independent business rows for ' + table);
      else if (!same(state[table], rows)) {
        if (clean) gap('Missing clean business seed for parent trial ' + order);
        else violation('Unexpected final business state for parent trial ' + order + ' at ' + table);
      }
    }
  }

  async function checkSide(trace, normalized, branch, expected, barrier, stage, role, runId, side) {
    const identity = runId + '/' + side;
    if (!trace || !Array.isArray(trace.events)) {
      gap('Missing parent invocation ' + role);
      return;
    }
    const events = trace.events;
    if (!orderedEvents(trace, identity, gap)) return;
    for (const event of normalized.events) event.runId = role;
    if (trace.failure || !Object.hasOwn(trace, 'value')) gap('Missing completed public invocation ' + role);
    else if (!same(trace.value, expected)) violation('Wrong result for parent invocation ' + branch.id);

    const starts = events.filter((e) => e.command === 'BEGIN');
    const ends = events.filter((e) => ['COMMIT', 'ROLLBACK'].includes(e.command));
    const begin = starts[0],
      end = ends[0];
    if (
      starts.length !== 1 ||
      ends.length !== 1 ||
      begin.inCallback ||
      end.inCallback ||
      events[0] !== begin ||
      events.at(-1) !== end
    )
      gap('Incomplete transaction boundaries at ' + role);
    if (begin) observedScope(begin, begin, command.isolation, gap, violation);

    const found = events.filter((e) => e.sql === plan.sql && e.locations.includes(plan.site) && e.inCallback);
    if (found.length !== 1) {
      gap('Missing unique dispatch of the bound parent lock at ' + role);
      return;
    }
    const lock = found[0];
    const frame = (declaration) =>
      declaration &&
      lock.locations.some((location) => typeof location === 'string' && inside(location, declaration));
    if (!frame(plan.writer?.publicOperation) || !frame(plan.writer?.repository) || !frame(plan.useCase))
      gap('Missing owning public operation, repository or use case at ' + role);
    if (
      !begin ||
      !end ||
      begin.completed >= lock.dispatch ||
      lock.completed >= end.dispatch ||
      lock.command !== 'SELECT' ||
      lock.rowCount !== 1 ||
      lock.parentLock?.role !== 'probe' ||
      lock.parentLock?.parameterMatches !== true ||
      lock.parentLock?.rowMatches !== true ||
      barrier?.dispatch !== lock.dispatch ||
      barrier.site !== plan.site ||
      barrier.session !== lock.session
    ) {
      gap('Missing scoped parent key, role or ' + stage + ' barrier at ' + role);
    }
    for (const event of events) {
      if (event.bypassedRunner || (event !== begin && event !== end && !event.inCallback))
        gap('Parent invocation dispatched outside its callback at ' + role);
      if (event.inCallback) observedScope(event, begin, command.isolation, gap, violation);
    }
    if (branch.kind === 'success' && same(expected, branch.result)) {
      const changed = plan.writer.writes.filter(
        (table) => !same(branch.state[table], recipe.shared.empty[table])
      );
      if (changed.length && end?.command === 'ROLLBACK')
        violation('Successful parent invocation rolled back its business write at ' + role);
      for (const table of changed) {
        const witnessed = events.some(
          (event) =>
            event.inCallback &&
            !event.bypassedRunner &&
            event.completed > lock.completed &&
            event.completed < end?.dispatch &&
            Number.isSafeInteger(event.rowCount) &&
            event.rowCount > 0 &&
            event.session === lock.session &&
            event.transaction === lock.transaction &&
            event.locations.some((l) => typeof l === 'string' && inside(l, plan.writer.entry)) &&
            plan.writer.sites.some(
              (site) =>
                event.locations.includes(site.location) &&
                site.sql === event.sql &&
                site.effects.some(
                  (effect) => effect.table === table && event.command === effect.action.toUpperCase()
                )
            )
        );
        if (!witnessed)
          gap('Missing attributed business write to ' + table + ' after the parent acquisition at ' + role);
      }
    }
    for (const prior of events.slice(1, lock.dispatch - 1)) {
      try {
        if (await safeBefore(prior, plan, recipe, catalog)) continue;
      } catch {}
      gap('Earlier dispatch can obscure the source of the parent wait at ' + role);
    }
    return { session: lock.session, transaction: lock.transaction };
  }

  for (const [index, order] of ['AB', 'BA'].entries()) {
    const matches = Array.isArray(evidence.trials)
      ? evidence.trials.filter((row) => row?.order === order)
      : [];
    const runId = scope(inputs, order);
    const [first, second] = branches(recipe, plan, order);
    if (
      matches.length !== 1 ||
      matches[0].runId !== runId ||
      matches[0].first !== first.id ||
      matches[0].second !== second.id
    ) {
      gap('Missing uniquely attributed parent trial ' + order);
      continue;
    }
    const row = matches[0],
      at = evidence.trials.indexOf(row),
      normalized = stable.trials[at];
    if (at !== index) violation('Parent trial inventory changed order');
    normalized.runId = order;
    matchState(row.before, recipe.shared.empty, true, order);
    matchState(row.after, plan.orders[order].state, false, order);

    const facts = {};
    for (const stage of ['before', 'after']) {
      const observed = verifiedReceipt(row.parent?.[stage], normalized.parent?.[stage], runId, stage, order);
      if (
        observed?.role !== 'probe_reader' ||
        observed?.readOnly !== 'on' ||
        !Number.isSafeInteger(observed?.count) ||
        observed.count < 0
      ) {
        gap('Missing independent read-only parent observation ' + order + '/' + stage);
      } else if (stage === 'after' && observed.count === 0) {
        if (facts.before) violation('Parent row was removed in trial ' + order);
        else gap('Parent row was unavailable before and after trial ' + order);
      } else if (
        observed.count !== 1 ||
        observed.keyMatches !== true ||
        observed.keyDigest !== createHash('sha256').update(String(plan.value)).digest('hex') ||
        typeof observed.rowDigest !== 'string' ||
        !token.test(observed.rowDigest)
      ) {
        gap('Parent row identity or full-row digest unavailable ' + order + '/' + stage);
      } else facts[stage] = observed.rowDigest;
    }
    if (facts.before && facts.after && facts.before !== facts.after)
      violation('Parent row was changed in trial ' + order);

    const t = row.trace,
      pair = t?.pair;
    const stablePair = normalized.trace?.pair;
    function reference(actual, copy, field, side = '') {
      if (!actual || actual[field] !== runId + side) {
        gap('Unattributed parent barrier or blocking observation in ' + order + side);
        return;
      }
      copy[field] = order + side;
    }
    reference(pair, stablePair, 'runId');
    reference(pair?.firstBarrier, stablePair?.firstBarrier, 'runId', '/first');
    reference(pair?.secondBarrier, stablePair?.secondBarrier, 'runId', '/second');
    for (const [i, edge] of (Array.isArray(pair?.blockers) ? pair.blockers : []).entries()) {
      const copy = stablePair.blockers[i];
      reference(edge, copy, 'runId');
      reference(edge, copy, 'holderRunId', '/first');
      reference(edge, copy, 'blockedRunId', '/second');
    }
    if (
      !pair ||
      pair.separateBackends !== true ||
      pair.site !== plan.site ||
      pair.firstStage !== 'after' ||
      pair.secondStage !== 'before'
    )
      gap('Missing bound acquisition barriers for ' + order);
    const holder = await checkSide(
      t?.first,
      normalized.trace?.first,
      first,
      plan.orders[order].first,
      pair?.firstBarrier,
      'after',
      order + '/first',
      runId,
      'first'
    );
    const waiter = await checkSide(
      t?.second,
      normalized.trace?.second,
      second,
      plan.orders[order].second,
      pair?.secondBarrier,
      'before',
      order + '/second',
      runId,
      'second'
    );
    if (
      !holder?.session ||
      !waiter?.session ||
      !holder.transaction ||
      !waiter.transaction ||
      holder.session === waiter.session ||
      holder.transaction === waiter.transaction ||
      pair?.waited !== true ||
      !Array.isArray(pair?.blockers) ||
      pair.blockers.length !== 1 ||
      !pair.blockers.some(
        (b) =>
          b?.blocked === waiter.session &&
          b.holder === holder.session &&
          b.dispatch === pair.secondBarrier?.dispatch
      )
    ) {
      gap('Missing pg_blocking_pids witness for parent trial ' + order);
    }
  }
  if (!Array.isArray(evidence.trials) || evidence.trials.length !== 2)
    gap('Incomplete parent trial inventory');
  return result;
}
