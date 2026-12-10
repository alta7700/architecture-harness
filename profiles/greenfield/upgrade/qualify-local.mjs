import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { digest } from './project.mjs';
import { encode } from './proposal.mjs';

// Simulated local decision channels for an explicitly synthetic application.
// Keep this harness separate from the product and never issue consumer decisions.
const [app, executable, evidenceDir] = process.argv.slice(2, 5).map((p) => resolve(p));
const target = process.argv[5] ?? '0.3.1';
assert.ok(['0.3.0', '0.3.1'].includes(target));
const git = (...args) => execFileSync('git', args, { cwd: app, encoding: 'utf8' }).trim();
const prior = JSON.parse(git('show', 'dev:.architecture/adoption.json'));
assert.equal(prior.id, 'neutral-021');
assert.equal(git('remote'), '');
const dir = mkdtempSync(join(evidenceDir, 'simulation-'));
function invoke(name, extra = []) {
  const cmd = spawnSync(executable, ['upgrade', '--to', target, '--evidence-dir', evidenceDir, ...extra], {
    cwd: app,
    encoding: 'utf8',
    maxBuffer: 24 * 1024 * 1024,
  });
  writeFileSync(join(dir, name + '-result.json'), cmd.stdout || '{}');
  const report = JSON.parse(cmd.stdout);
  if (cmd.status !== 0) throw Error(name + ' failed: ' + JSON.stringify(report));
  return report;
}
const prepared = invoke('prepare');
assert.equal(prepared.phase, 'ready for independent review');
const review = encode({
  ...prepared.reviewContext,
  role: 'reviewer',
  actor: 'fixture-reviewer',
  verdict: 'approve',
  date: '2026-12-10',
  reason: 'Synthetic independent-channel control over the measured upgrade candidate.',
});
const reviewPath = join(dir, 'review.json');
writeFileSync(reviewPath, review);
const auth = ['--resume', '--review', reviewPath, '--review-sha256', digest(review)];
const reviewed = invoke('review', auth);
const owner = encode(reviewed.ownerStatement),
  ownerPath = join(dir, 'owner.json');
writeFileSync(ownerPath, owner);
const adopted = invoke('adopt', [
  ...auth,
  '--owner',
  ownerPath,
  '--owner-sha256',
  digest(owner),
  '--integrate',
]);
assert.equal(adopted.phase, 'integrated and replayed local decision');
assert.equal(git('rev-parse', 'dev'), adopted.decision);
const replay = invoke('no-op', ['--resume']);
assert.equal(replay.phase, 'verified current release');
console.log(
  JSON.stringify(
    {
      channel: 'synthetic local records',
      base: prepared.base,
      origin: prepared.origin,
      review: reviewed.review.revision,
      decision: adopted.decision,
      prospective: prepared.prospective,
      baseline: adopted.final,
      replay: replay.receipt,
      historical: adopted.historical,
    },
    null,
    2,
  ),
);
