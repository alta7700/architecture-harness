import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [checker, receipts, baseId, implementationId, change] = process.argv.slice(2);
const driver = join(checker, 'node_modules/architecture-harness/dist/driver');
const { compareReports } = await import(pathToFileURL(join(driver, 'lifecycle.js')));
const { Snapshot } = await import(pathToFileURL(join(driver, 'git.js')));
const read = (file) => JSON.parse(readFileSync(join(receipts, file)));
const archive = read('after-archive.json').evidence.conformance.receipts;
const implementation = new Snapshot(implementationId), base = new Snapshot(baseId);
const head = new Snapshot(archive.review), evidence = new Snapshot(archive.evidence);
const left = evidence.json('architecture/decisions/' + change + '/evidence.json');
const right = read('accept-readiness-' + head.commit + '.json');
const orders = (r) => r.evidence.transactions.observed.filter((row) => row.command === 'Orders.place');
const placed = (r) => orders(r).find((row) => row.mode === 'branch' && row.branch === 'placed');
const slot = (r) => orders(r).find((row) => row.mode === 'compatible-readers' && row.schedule === 'AB');
assert.equal(right.verdict.exit, 0);
assert.notEqual(left.input.headCommit, head.commit);
assert.notEqual(placed(left).trace.value.receipt.createdAt, placed(right).trace.value.receipt.createdAt);
assert.notEqual(placed(left).snapshots.before.runId, placed(right).snapshots.before.runId);

const controls = [];
function check(label, mutate, blocked, incomplete, side = 'reviewed') {
  const submitted = structuredClone(right), reviewed = structuredClone(left);
  mutate(side === 'reviewed' ? reviewed : submitted);
  const result = compareReports(base, implementation, head, change, reviewed, submitted, false);
  assert.equal(Boolean(result.blockers.length), blocked, label + ': ' + JSON.stringify(result));
  assert.equal(Boolean(result.gaps.length), incomplete, label + ': ' + JSON.stringify(result));
  controls.push({ label, side, exit: incomplete ? 2 : blocked ? 1 : 0 });
}
const shifted = (r) => { placed(r).trace.value.receipt.createdAt = '2000-01-01T00:00:00.000Z'; };
check('independent verified runs', () => {}, false, false);
check('swapped public receipts', (r) => {
  const { first, second } = slot(r).trace;
  [first.value, second.value] = [second.value, first.value];
}, true, false);
check('wrong public clock', shifted, true, false, 'submitted');
check('snapshot from the other revision', (r) => {
  placed(r).snapshots.before = placed(right).snapshots.before;
}, false, true);
check('missing command inventory', (r) => {
  r.evidence.transactions.observed = r.evidence.transactions.observed.filter((row) => row.command !== 'Orders.place');
}, false, true);
check('event from the wrong run', (r) => { placed(r).trace.events[0].runId = 'wrong-run'; }, false, true);
check('wrong time alongside missing snapshot', (r) => {
  shifted(r);
  delete slot(r).snapshots.before;
}, true, true);
check('different stable statement evidence', (r) => {
  placed(r).trace.events[0].locations.push('additional-site.ts:1');
}, true, false);
check('changed legacy observation', (r) => {
  r.evidence.transactions.observed.find((row) => row.command.startsWith('Storage.')).mode = 'other';
}, true, false);
check('unrelated legacy difference alongside a proof gap', (r) => {
  delete slot(r).snapshots.before;
  r.evidence.transactions.observed.find((row) => row.command.startsWith('Storage.')).mode = 'other';
}, true, true);
check('stable statement difference in a verified row alongside a proof gap', (r) => {
  delete slot(r).snapshots.before;
  placed(r).trace.events[0].locations.push('additional-site.ts:1');
}, true, true);
check('different presented summary alongside a proof gap', (r) => {
  delete slot(r).snapshots.before;
  r.evidence.transactions.sharedCommands.find((c) => c.command === 'Orders.place').isolation = 'SERIALIZABLE';
}, true, true);
check('reordered verified observation alongside a proof gap', (r) => {
  delete slot(r).snapshots.before;
  const rows = r.evidence.transactions.observed;
  const first = rows.indexOf(placed(r));
  assert.ok(first > 0 && rows[first - 1].command.startsWith('Storage.'));
  [rows[first - 1], rows[first]] = [rows[first], rows[first - 1]];
}, true, true);
check('an absent early row preserves an independent later difference', (r) => {
  const other = orders(r).find((row) => row.mode === 'branch' && row.branch === 'another-attempt');
  other.trace.events[0].locations.push('additional-site.ts:1');
  const rows = r.evidence.transactions.observed;
  rows.splice(rows.indexOf(placed(r)), 1);
}, true, true);
check('two present attributed rows in the wrong order', (r) => {
  const rows = r.evidence.transactions.observed;
  const first = rows.indexOf(placed(r));
  [rows[first], rows[first + 1]] = [rows[first + 1], rows[first]];
}, true, false);
check('an absent early row alone', (r) => {
  const rows = r.evidence.transactions.observed;
  rows.splice(rows.indexOf(placed(r)), 1);
}, false, true);
check('missing summary alone', (r) => {
  delete r.evidence.transactions.sharedCommands;
}, false, true);
check('missing summary alongside a wrong public clock', (r) => {
  shifted(r);
  r.evidence.transactions.sharedCommands = [];
}, true, true);
writeFileSync(join(receipts, 'readiness-controls.json'), JSON.stringify({
  base: base.commit, implementation: implementation.commit, evidence: evidence.commit, review: head.commit, controls
}, null, 2) + '\n');
