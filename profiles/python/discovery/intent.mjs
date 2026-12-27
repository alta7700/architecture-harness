import { authority } from './authority.mjs';
import { readFileSync } from 'node:fs';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';

const fixture = JSON.parse(readFileSync(new URL('intent.json',import.meta.url)));
export const proposal = structuredClone(fixture);
export const intentPath = '.architecture/intent.json';

// Only an externally selected, adopted base can supply permissions. A proposal
// can be inspected for differences but never changes the trial's expectations.
export function intent(base, head, adopted, service, findings, gaps) {
  const trial = service ? fixture : {issue:fixture.issue};
  const inputs = adopted ? base.json(intentPath) : trial;
  const operations = new Set();
  for (const [id,value] of Object.entries(inputs)) {
    if (!value.operation || !value.owner || !value.access || !value.obligations?.length ||
        operations.has(value.operation)) throw Error('Invalid protected intent '+id);
    operations.add(value.operation);
  }
  if (adopted && digest(inputs)!==adopted.policy.intentSha256) throw Error('Intent binding mismatch');
  const proposed = head.entries.has(intentPath) ? head.json(intentPath) : null;
  if (proposed && digest(inputs)!==digest(proposed)) {
    gaps.push('Project intent differs from trusted inputs');
    if (adopted) findings.push({rule:'GOV-01',severity:'error',id:'intent',location:intentPath,
      reason:'Unapproved intent change'});
  }
  if (adopted && service && base.commit === transition.base) {
    if (digest(base.json('.architecture/runner.json')) !== digest(transition.inherited) ||
        Object.hasOwn(inputs,'return')) throw Error('Wrong predecessor');
    const composed={...inputs,...transition.intent};
    const grant=authority(transition,head,adopted.policy,composed);
    if(grant || head.commit===transition.implementation && head.tree===transition.tree)
      return { inputs:composed, proposed, source:base.commit, adopted:!!grant, transition,
        ...(grant ? {grant} : {}) };
  }
  return { inputs, proposed, source:adopted ? base.commit : 'synthetic trial', adopted:!!adopted };
}

export const {transition} = JSON.parse(readFileSync(new URL('returns.json',import.meta.url)));
export const pending = 'Unadopted successor: independent transition review and decision required';
