import { createHash } from 'node:crypto';
import { digest, safePath } from '../core/public.js';
import { Snapshot, git } from './git.js';

export function changeDirectory(snapshot: Snapshot, change: string) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(change)) throw Error('Invalid OpenSpec change identifier');
  const current = 'openspec/changes/' + change;
  const archived = new RegExp(
    '^openspec/changes/archive/\\d{4}-\\d{2}-\\d{2}-' + change + '/obligations\\.json$'
  );
  const archives = [...snapshot.entries.keys()].filter((p) => archived.test(p));
  const roots = archives.map((p) => p.slice(0, -'/obligations.json'.length));
  if (snapshot.entries.has(current + '/obligations.json')) roots.push(current);
  if (roots.length !== 1) throw Error('Missing or ambiguous active/archived inventory ' + change);
  return roots[0];
}
function heading(text: string, name: string) {
  const lines = text.split(/\r?\n/);
  const headers: { line: number; depth: number; name: string }[] = [];
  let fence = '';
  for (const [i, line] of lines.entries()) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = '';
      continue;
    }
    const match = !fence && /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (match) headers.push({ line: i, depth: match[1].length, name: match[2] });
  }
  const picked = headers.filter((h) => h.name === name);
  if (picked.length !== 1) throw Error('Missing or ambiguous heading: ' + name);
  const h = picked[0],
    end = headers.find((v) => v.line > h.line && v.depth <= h.depth);
  return lines.slice(h.line, end?.line).join('\n').trimEnd();
}
function pointer(doc: unknown, ref: string) {
  if (!ref.startsWith('/')) throw Error('Unsupported obligation reference');
  let value = doc;
  for (const segment of ref.slice(1).split('/')) {
    const k = segment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, k))
      throw Error('Missing selector ' + ref);
    value = (value as Record<string, unknown>)[k];
  }
  return value;
}
function expand(value: unknown, doc: unknown, seen: Set<string>): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => expand(v, doc, seen));
  const obj = value as Record<string, unknown>;
  if (Object.hasOwn(obj, '$ref')) {
    const ref = obj.$ref;
    if (typeof ref !== 'string' || !ref.startsWith('#/') || seen.has(ref) || Object.keys(obj).length !== 1)
      throw Error('Unsupported or cyclic obligation reference');
    return [ref, expand(pointer(doc, ref.slice(1)), doc, new Set(seen).add(ref))];
  }
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, expand(v, doc, seen)]));
}
export function selected(snapshot: Snapshot, dir: string, selector: string): unknown {
  const index = selector.indexOf('#'),
    file = selector.slice(0, index),
    fragment = selector.slice(index + 1);
  if (index <= 0 || !safePath(file) || !fragment) throw Error('Invalid obligation selector ' + selector);
  if (file.endsWith('.md')) return heading(snapshot.read(dir + '/' + file).toString(), fragment);
  if (!file.endsWith('.json')) throw Error('Unsupported obligation selector ' + selector);
  const doc = snapshot.json(dir + '/' + file);
  return expand(pointer(doc, fragment), doc, new Set());
}
export function ancestor(a: string, b: string) {
  git('merge-base', '--is-ancestor', a, b);
}
export function lastChange(at: Snapshot, path: string) {
  const rev = git('log', '-1', '--format=%H', at.commit, '--', path).toString().trim();
  return new Snapshot(rev);
}
type Obligation = { id: string; version: number; selectors: string[] };
export function approvalEvidence(base: Snapshot, head: Snapshot, change: string, roots: string[]) {
  const dir = changeDirectory(head, change);
  const file = 'architecture/decisions/' + change + '/approval.json';
  const approval = base.json(file);
  const checkpoint = lastChange(base, file);
  const design = new Snapshot(approval.designCommit),
    review = new Snapshot(approval.independentReview.commit);
  const inventory = design.read(approval.inventory.path);
  const hash = createHash('sha256').update(inventory).digest('hex');
  const agreed = JSON.parse(inventory.toString()),
    submitted = head.json(dir + '/obligations.json');
  const gaps: string[] = [],
    blockers: string[] = [];
  if (
    approval.authority !== 'maintainer' ||
    approval.decision !== 'approved' ||
    approval.change !== change ||
    approval.inventory.commit !== design.commit ||
    approval.inventory.sha256 !== hash ||
    approval.inventory.path !== changeDirectory(design, change) + '/obligations.json' ||
    agreed.change !== change
  )
    blockers.push('Approval does not identify this inventory and design');
  if (checkpoint.entries.get(file)?.oid !== head.entries.get(file)?.oid)
    blockers.push('Approval changed after the accepted checkpoint');
  ancestor(design.commit, review.commit);
  ancestor(review.commit, checkpoint.commit);
  ancestor(checkpoint.commit, head.commit);
  const reviewPath = approval.independentReview.path;
  if (!safePath(reviewPath)) throw Error('Invalid independent review path');
  const reviewText = review.read(reviewPath).toString();
  const decision = reviewPath.endsWith('.json') ? JSON.parse(reviewText) : undefined;
  const acceptedReview = decision
    ? decision.verdict === 'approved' &&
      decision.role === 'independent reviewer' &&
      decision.designCommit === design.commit
    : reviewText
        .split('\n')
        .some(
          (l) =>
            l.startsWith('**Verdict.** Ready for maintainer design approval') && l.includes(design.commit)
        );
  if (design.commit === review.commit || review.commit === checkpoint.commit || !acceptedReview)
    blockers.push('Missing separate favorable independent design review');
  const application = new Snapshot(agreed.acceptedApplication);
  ancestor(application.commit, design.commit);
  if (
    git('log', '--format=%H', '--full-history', application.commit + '..' + checkpoint.commit, '--', ...roots)
      .length
  )
    blockers.push('Implementation preceded feature approval');
  const ids = (list: Obligation[]) => list.map(({ id, version }) => ({ id, version }));
  if (!Array.isArray(agreed.obligations) || !agreed.obligations.length) throw Error('Missing obligations');
  if (
    digest(ids(agreed.obligations)) !== digest(approval.obligations) ||
    digest(agreed) !== digest(submitted)
  )
    blockers.push('Obligation inventory or versions changed');
  const sourceDir = changeDirectory(design, change);
  const checked: { id: string; version: number; selector: string; sha256: string }[] = [];
  const editorialFile = 'architecture/decisions/' + change + '/editorial.json';
  const editorial = head.entries.has(editorialFile) ? head.json(editorialFile) : [];
  for (const obligation of agreed.obligations as Obligation[]) {
    if (!Array.isArray(obligation.selectors) || !obligation.selectors.length)
      throw Error('Missing selectors for ' + obligation.id);
    for (const selector of obligation.selectors) {
      const before = digest(selected(design, sourceDir, selector)),
        after = digest(selected(head, dir, selector));
      checked.push({ id: obligation.id, version: obligation.version, selector, sha256: after });
      if (before === after) continue;
      const eq =
        selector.includes('.md#') &&
        editorial.find(
          (e: Record<string, string>) =>
            e.id === obligation.id &&
            e.selector === selector &&
            e.before === before &&
            e.after === after &&
            e.designCommit === design.commit &&
            e.role === 'independent reviewer' &&
            e.reason?.trim()
        );
      if (eq) {
        try {
          const edited = new Snapshot(eq.editedCommit),
            receipt = lastChange(head, editorialFile);
          ancestor(design.commit, edited.commit);
          ancestor(edited.commit, receipt.commit);
          if (
            !eq.reviewer?.trim() ||
            edited.commit === receipt.commit ||
            digest(selected(edited, changeDirectory(edited, change), selector)) !== after
          )
            blockers.push('Invalid editorial disposition ' + selector);
        } catch {
          blockers.push('Unverifiable editorial disposition ' + selector);
        }
      }
      if (!eq) blockers.push('Stale ' + obligation.id + ' v' + obligation.version + ' at ' + selector);
    }
  }
  const specFiles = (s: Snapshot, d: string) =>
    [...s.entries.keys()]
      .filter((p) => p.startsWith(d + '/specs/') && p.endsWith('/spec.md'))
      .map((p) => p.slice(d.length + 1))
      .sort();
  const oldSpecs = specFiles(design, sourceDir),
    newSpecs = specFiles(head, dir);
  if (digest(oldSpecs) !== digest(newSpecs)) blockers.push('Functional specification scope changed');
  for (const path of oldSpecs.filter((p) => newSpecs.includes(p))) {
    // All changed normative text must belong to an independently disposed selector.
    const normalized = (s: Snapshot, d: string) => {
      let text = s.read(d + '/' + path).toString();
      const anchors = new Set<string>(
        (agreed.obligations as Obligation[])
          .flatMap((o) => o.selectors)
          .filter((sel) => sel.startsWith(path + '#'))
          .map((sel) => sel.slice(path.length + 1))
      );
      for (const name of anchors) text = text.replace(heading(text, name), '[selected ' + name + ']');
      return text;
    };
    if (normalized(design, sourceDir) !== normalized(head, dir))
      blockers.push('Changed functional scope outside selectors: ' + path);
  }
  return {
    change,
    dir,
    checkpoint: checkpoint.commit,
    design: design.commit,
    review: review.commit,
    inventorySha256: hash,
    checked,
    blockers,
    gaps
  };
}
