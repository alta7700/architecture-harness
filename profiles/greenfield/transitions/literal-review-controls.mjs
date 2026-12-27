import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyPair } from '../astro/join.mjs';
import { checkStaleDecisions } from './literal-review-stale.mjs';

const [checker, receipts, baseId, implementationId, change, scenario] = process.argv.slice(2);
const driver = join(checker, 'node_modules/architecture-harness/dist/driver');
const { compareReports } = await import(pathToFileURL(join(driver, 'lifecycle.js')));
const { Snapshot } = await import(pathToFileURL(join(driver, 'git.js')));
const read = (file) => JSON.parse(readFileSync(join(receipts, file)));
const archive = read('after-archive.json').evidence.conformance.receipts;
const implementation = new Snapshot(implementationId), base = new Snapshot(baseId);
const head = new Snapshot(archive.review), evidence = new Snapshot(archive.evidence);
const reviewedPath = 'architecture/decisions/' + change + '/evidence.json';
const raw = evidence.read(reviewedPath), left = JSON.parse(raw);
const right = read('accept-readiness-' + head.commit + '.json');
const mixed = scenario === 'mixed-review';
const command = mixed ? 'Orders.record' : 'Orders.place';
const rows = (r) => r.evidence.transactions.observed;
const find = (r, mode, branch) => rows(r).find((row) =>
  row.command === command && row.mode === mode && (!branch || row.branch === branch));
const placed = (r) => find(r, 'branch', mixed ? 'recorded' : 'placed');
const paired = (r) => find(r, 'race-commit');
const legacy = (r) => rows(r).find((row) => row.command.startsWith('Storage.'));
const [a, b] = [left, right].map(placed);
assert.notEqual(left.input.headCommit, head.commit);
assert.notEqual(a.trace.events[0].runId, b.trace.events[0].runId);
assert.deepEqual(a.trace.value, b.trace.value);
if (!mixed) assert.equal(typeof a.trace.value.runId, 'string');
const checks = [];
function check(label, mutate, blocked, incomplete, both = false) {
  const submitted = structuredClone(right), reviewed = structuredClone(left);
  mutate(reviewed);
  if (both) mutate(submitted);
  const original = JSON.stringify([reviewed, submitted]);
  const result = compareReports(base, implementation, head, change, reviewed, submitted, false);
  assert.equal(Boolean(result.blockers.length), blocked, label + ': ' + JSON.stringify(result));
  assert.equal(Boolean(result.gaps.length), incomplete, label + ': ' + JSON.stringify(result));
  assert.equal(result.scopedTransactions, true);
  assert.equal(result.persistedReceipts, mixed);
  assert.equal(JSON.stringify([reviewed, submitted]), original, 'modified original evidence: ' + label);
  checks.push({ label, exit: incomplete ? 2 : blocked ? 1 : 0 });
}
const dropSide = (r) => { delete paired(r).trace.second; };
function reorder(r) {
  const all = rows(r), i = all.indexOf(placed(r));
  assert.equal(all[i + 1].command, command);
  [all[i], all[i + 1]] = [all[i + 1], all[i]];
}
function wrongResult(r) { placed(r).trace.value.status = 'NOT_RECORDED'; }
check('both independently replayed reports', () => {}, false, false);
const application = read('application-' + implementationId + '.json');
for (const name of ['Unknown.command', 'Storage.acceptCopy']) {
  const extraRow = { ...structuredClone(placed(left)), command: name };
  const extra = (r) => { rows(r).push(structuredClone(extraRow)); };
  check('unclaimed scoped row on both heads as ' + name, extra, false, true, true);
  const unclaimed = structuredClone(read('check-' + implementationId + '.json'));
  extra(unclaimed);
  assert.throws(() => verifyPair(process.cwd(), baseId, implementationId, application, unclaimed),
    (error) => error.exitCode === 2 && error.message.includes('misattributed transaction observation'));
}
check('literal statement text', (r) => { placed(r).trace.events[0].sql += ' '; }, true, false);
check('participating operation site', (r) => {
  placed(r).trace.events[1].locations.push('apps/api/extra.ts:19');
}, true, false);
check('literal public result', wrongResult, true, false);
check('different observed population', (r) => { placed(r).after['public.orders'] = []; }, true, false);
check('an unavailable post-state', (r) => { delete placed(r).after; }, false, true);
check('reordered complete observations', reorder, true, false);
check('missing paired side', dropSide, false, true);
check('other head on pair waiter', (r) => { paired(r).trace.second = paired(right).trace.second; }, false, true);
check('a public result belonging entirely to another execution', (r) => {
  paired(r).trace.second = structuredClone(paired(right).trace.second);
  paired(r).trace.second.value.status = 'FOREIGN';
}, false, true);
check('missing side with different SQL in its verified peer', (r) => {
  dropSide(r);
  paired(r).trace.first.events[0].sql += ' ';
}, true, true);
check('missing initial state with wrong public result', (r) => {
  delete placed(r).before;
  wrongResult(r);
}, true, true);
check('missing initial state with independently wrong post-state', (r) => {
  delete placed(r).before;
  placed(r).after['public.orders'] = [];
}, true, true);
check('missing side with independent reordered rows', (r) => { dropSide(r); reorder(r); }, true, true);
check('missing early observation with independent later fact', (r) => {
  rows(r).splice(rows(r).indexOf(placed(r)), 1);
  paired(r).trace.first.events[0].locations.push('other.ts:1');
}, true, true);
check('malformed early statement with independent later wrong replay', (r) => {
  placed(r).trace.events[1] = null;
  find(r, 'retry').trace.value.status = 'WRONG_REPLAY';
}, true, true);
check('duplicate observation', (r) => { rows(r).push(structuredClone(paired(r))); }, false, true);
check('missing literal transaction control SQL', (r) => { delete placed(r).trace.events[0].sql; }, false, true);
check('missing SQL with independently different later statement', (r) => {
  delete placed(r).trace.events[0].sql;
  placed(r).trace.events.at(-1).sql += ' ';
}, true, true);
check('missing ordered statement', (r) => { placed(r).trace.events.splice(1, 1); }, false, true);
check('missing all scoped rows', (r) => {
  r.evidence.transactions.observed = rows(r).filter((row) => row.command !== command);
}, false, true);
check('changed legacy evidence alongside a missing side', (r) => {
  dropSide(r);
  legacy(r).mode = 'other';
}, true, true);
check('participant summary', (r) => {
  r.evidence.transactions.sharedCommands.find((c) => c.command === command).participants[0].operation = 'other';
}, true, false);
check('retry reads the wrong preceding state', (r) => {
  find(r, 'retry').before = structuredClone(placed(r).before);
}, false, true);
if (!mixed) {
  check('business result field named runId', (r) => { placed(r).trace.value.runId = 'other'; }, true, false);
  check('unknown business field named runId stays literal', (r) => {
    placed(r).trace.events[0].extra = { runId: 'literal' };
  }, true, false);
  check('wrong expiry stage attribution', (r) => {
    const after = find(r, 'late').trace.expiry.after;
    Object.values(after)[0].runId = placed(r).trace.events[0].runId;
  }, false, true);
} else {
  const gen = (r) => rows(r).find((row) => row.command === 'Orders.place' &&
    row.mode === 'branch' && row.branch === 'placed');
  assert.notEqual(gen(left).trace.value.receipt.createdAt, gen(right).trace.value.receipt.createdAt);
  check('generated receipt violation and literal proof gap', (r) => {
    dropSide(r);
    gen(r).trace.value.receipt.createdAt = '2000-01-01T00:00:00.000Z';
  }, true, true);
  check('unavailable generated proof and changed literal result', (r) => {
    delete gen(r).snapshots.before;
    wrongResult(r);
  }, true, true);
}
if (!mixed) checkStaleDecisions({ checker, base: base.commit, head: head.commit, change });
assert.deepEqual(evidence.read(reviewedPath), raw);
writeFileSync(join(receipts, 'literal-review-controls.json'), JSON.stringify({ scenario, checks }, null, 2) + '\n');
