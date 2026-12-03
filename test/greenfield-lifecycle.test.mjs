import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { Snapshot } from '../dist/driver/git.js';
import { approvalEvidence, changeDirectory } from '../dist/driver/obligations.js';

const change = 'receipt-title';
const active = 'openspec/changes/' + change;
const archived = 'openspec/changes/archive/2026-01-15-' + change;
const decisions = 'architecture/decisions/' + change;
const inventoryPath = active + '/obligations.json';
const functionalSpec = 'specs/receipt-response/spec.md';
const ownerSelector = 'design.md#Ownership';
const contractSelector = 'contract.json#/operations/checkout';
const guarantee = '### Requirement: Return a title\nCheckout SHALL return the receipt ID and title.\n';
const ownership = '## Ownership\nLoans owns receipts.';
const editorial = '## Ownership\nReceipts are owned by Loans.';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (value) => JSON.stringify(value, null, 2) + '\n';

function contract() {
  return {
    operations: {
      checkout: { success: { $ref: '#/$defs/Receipt' } },
      status: { description: 'Read project status' }
    },
    $defs: {
      Receipt: { type: 'object', required: ['title'], properties: { title: { $ref: '#/$defs/Title' } } },
      Title: { type: 'string' }
    }
  };
}

function history(t) {
  const previous = process.cwd();
  const directory = mkdtempSync(join(tmpdir(), 'harness-lifecycle-'));
  process.chdir(directory);
  t.after(() => {
    process.chdir(previous);
    rmSync(directory, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  git('init', '-q');
  function write(path, content) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  function commit(message, author = 'Fixture Author') {
    git('add', '.');
    git(
      '-c',
      'user.name=' + author,
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'commit.gpgSign=false',
      'commit',
      '-qm',
      message
    );
    return git('rev-parse', 'HEAD');
  }
  write('api/loans.ts', 'export const baseline = true;\n');
  const application = commit('Establish the synthetic receipt application');
  write(
    'architecture/decisions/accept-application.md',
    'The fixture maintainer accepts ' + application + '.\n'
  );
  const applicationAcceptance = commit('Record baseline acceptance', 'Fixture Maintainer');
  const inventory = {
    change,
    acceptedApplication: application,
    applicationAcceptance,
    obligations: [
      {
        id: 'public-receipt',
        version: 1,
        selectors: [ownerSelector, functionalSpec + '#Requirement: Return a title', contractSelector]
      }
    ]
  };
  write(inventoryPath, json(inventory));
  write(active + '/design.md', '# Receipt design\n\n' + ownership + '\n');
  write(active + '/' + functionalSpec, '# Receipt response\n\n## ADDED Requirements\n\n' + guarantee);
  write(active + '/contract.json', json(contract()));
  const design = commit('Propose the receipt and its versioned guarantees');
  const reviewPath = decisions + '/design-review.md';
  write(
    reviewPath,
    '# Independent design review\n\n**Verdict.** Ready for maintainer design approval at standalone revision `' +
      design +
      '`.\n'
  );
  const review = commit('Review the exact receipt design', 'Fixture Reviewer');
  function approve(independentReview = review) {
    const receipt = {
      change,
      decision: 'approved',
      authority: 'maintainer',
      designCommit: design,
      independentReview: { commit: independentReview, path: reviewPath },
      inventory: { commit: design, path: inventoryPath, sha256: sha(json(inventory)) },
      obligations: [{ id: 'public-receipt', version: 1 }]
    };
    write(decisions + '/approval.json', json(receipt));
    return commit('Approve the independently reviewed design', 'Fixture Maintainer');
  }
  const approved = approve();
  const checkout = (revision) => git('switch', '--quiet', '--detach', revision);
  const evidence = (base, head) => approvalEvidence(new Snapshot(base), new Snapshot(head), change, ['api']);
  return { write, commit, checkout, evidence, approve, design, review, reviewPath, approved, inventory };
}

test('pre-Apply evidence on a synthetic, independently reviewed Git history', async (t) => {
  const f = history(t);
  await t.test('the ordered decision covers exactly the selected guarantees', () => {
    const result = f.evidence(f.approved, f.approved);
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(result.gaps, []);
    assert.equal(result.design, f.design);
    assert.equal(result.review, f.review);
    assert.equal(result.checkpoint, f.approved);
    assert.deepEqual(
      result.checked.map((row) => row.selector),
      f.inventory.obligations[0].selectors
    );
  });

  await t.test('a candidate cannot supply an approval missing from its accepted base', () => {
    assert.throws(() => f.evidence(f.review, f.approved), /approval\.json/);
  });

  await t.test('a design and source tree on a sibling branch cannot reuse checkpoint ancestry', () => {
    f.checkout(f.design);
    f.write('api/title.ts', "export const title = 'Fixture title';\n");
    const sibling = f.commit('Implement on an independent lineage without the approval checkpoint');
    assert.throws(() => f.evidence(f.approved, sibling), /ancestor|ancestry/i);
  });

  await t.test('an implementation that predates approval is held even after a revert', () => {
    f.checkout(f.review);
    f.write('api/title.ts', "export const title = 'Fixture title';\n");
    f.commit('Implement the proposed receipt before the decision');
    rmSync('api/title.ts');
    f.commit('Restore the original application before approval');
    const late = f.approve();
    assert.match(f.evidence(late, late).blockers.join('\n'), /preceded|before|late/i);
  });

  await t.test('a review explicitly withholding clearance cannot authorize Apply', () => {
    f.checkout(f.design);
    f.write(
      f.reviewPath,
      '# Independent design review\n\n**Verdict.** Hold. The reviewer rejects design `' + f.design + '`.\n'
    );
    const rejected = f.commit('Record an adverse independent design verdict', 'Fixture Reviewer');
    const approved = f.approve(rejected);
    const result = f.evidence(approved, approved);
    assert.match([...result.blockers, ...result.gaps].join('\n'), /review|verdict/i);
  });

  await t.test('widening a twice-referenced schema invalidates the unchanged operation selector', () => {
    f.checkout(f.approved);
    const widened = contract();
    widened.$defs.Title.type = ['string', 'null'];
    f.write(active + '/contract.json', json(widened));
    const head = f.commit('Allow a null receipt title');
    assert.match(f.evidence(f.approved, head).blockers.join('\n'), /public-receipt/);
  });

  await t.test('an unresolved transitive definition prevents comparison of the obligation', () => {
    f.checkout(f.approved);
    const unresolved = contract();
    delete unresolved.$defs.Title;
    f.write(active + '/contract.json', json(unresolved));
    const head = f.commit('Drop the referenced title definition');
    assert.throws(() => f.evidence(f.approved, head), /Title/);
  });

  await t.test('an unrelated operation retains approval of the checkout contract', () => {
    f.checkout(f.approved);
    const unrelated = contract();
    unrelated.operations.status.description = 'Read the status of the service';
    f.write(active + '/contract.json', json(unrelated));
    const head = f.commit('Clarify the separate status operation');
    const result = f.evidence(f.approved, head);
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(result.gaps, []);
  });

  await t.test('a new requirement in this feature outside all prior selectors requires review', () => {
    f.checkout(f.approved);
    f.write(
      active + '/' + functionalSpec,
      '# Receipt response\n\n## ADDED Requirements\n\n' +
        guarantee +
        '\n### Requirement: Promise a due date\nCheckout SHALL return a due date in every receipt.\n'
    );
    const head = f.commit('Expand the receipt guarantee after approval');
    const result = f.evidence(f.approved, head);
    assert.ok(result.blockers.length + result.gaps.length > 0, 'An unreviewed new promise must hold Apply');
  });

  await t.test('changing the obligation version invalidates the original decision', () => {
    f.checkout(f.approved);
    const revised = structuredClone(f.inventory);
    revised.obligations[0].version = 2;
    f.write(inventoryPath, json(revised));
    const head = f.commit('Revise the approved obligation version');
    assert.match(f.evidence(f.approved, head).blockers.join('\n'), /version|inventory/i);
  });

  await t.test('editorial equivalence applies only to the independently reviewed exact text', () => {
    f.checkout(f.approved);
    f.write(active + '/design.md', '# Receipt design\n\n' + editorial + '\n');
    const edited = f.commit('Reword receipt ownership');
    assert.match(f.evidence(f.approved, edited).blockers.join('\n'), /public-receipt/);
    const equivalence = {
      id: 'public-receipt',
      selector: ownerSelector,
      designCommit: f.design,
      editedCommit: edited,
      before: sha(JSON.stringify(ownership)),
      after: sha(JSON.stringify(editorial)),
      role: 'independent reviewer',
      reviewer: 'Fixture Reviewer',
      reason: 'Both sentences assign ownership of every receipt to Loans.'
    };
    f.write(decisions + '/editorial.json', json([{ ...equivalence, editedCommit: f.design }]));
    const wrongRevision = f.commit('Attach the right text to an unrelated edit revision', 'Fixture Reviewer');
    const rejected = f.evidence(f.approved, wrongRevision);
    assert.ok(
      rejected.blockers.length + rejected.gaps.length > 0,
      'Equivalence must identify the actual edit revision'
    );
    f.checkout(edited);
    f.write(decisions + '/editorial.json', json([equivalence]));
    const reviewed = f.commit('Record independent equivalence for the exact edit', 'Fixture Reviewer');
    const result = f.evidence(f.approved, reviewed);
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(result.gaps, []);
    f.write(active + '/design.md', '# Receipt design\n\n## Ownership\nCatalog owns receipts.\n');
    const changed = f.commit('Transfer ownership without a new decision');
    assert.match(f.evidence(f.approved, changed).blockers.join('\n'), /public-receipt/);
  });

  await t.test('relocation retains the same obligations and ambiguous duplicate inventories are held', () => {
    f.checkout(f.approved);
    mkdirSync(dirname(archived), { recursive: true });
    renameSync(active, archived);
    const similarChange = 'renew-' + change;
    f.write(
      'openspec/changes/archive/2026-01-14-' + similarChange + '/obligations.json',
      json({ ...f.inventory, change: similarChange })
    );
    const moved = f.commit('Relocate the approved feature into its dated archive');
    assert.equal(changeDirectory(new Snapshot(moved), change), archived);
    const result = f.evidence(f.approved, moved);
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(result.gaps, []);
    assert.equal(result.checkpoint, f.approved);
    f.write(inventoryPath, json(f.inventory));
    const ambiguous = f.commit('Restore a conflicting active inventory');
    assert.throws(() => changeDirectory(new Snapshot(ambiguous), change), /ambiguous/i);
  });
});
