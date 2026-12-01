# Tasks

Begin after the maintainer approves the reviewed Phase 3 design and the three capability deltas.

## 1. Describe the component and policy boundaries

- [x] 1.1 Publish the component map and CLI input/output contract under `docs/architecture/`. Trace one local and one CI call through the same core with explicit revisions. Mark the Phase 4 and Phase 5 delivery boundaries and the dependencies that may cross each component boundary.
- [x] 1.2 Supply versioned, parseable greenfield binding and policy examples. Walk through first adoption with no prior base, an ambiguous workspace, scoped onboarding, tightening a budget, an unapproved relaxation even when all old checks pass, an expired exception, and a profile upgrade. Show effective origins, the approved base, the proposed diff and preservation of local settings.

## 2. Specify the verification evidence

- [x] 2.1 Give a versioned required-check inventory, adapter result and aggregate report example. Derive exits for valid clean, warning, hard violation with reporter exit zero, and missing, stale, malformed or partially covered reports. Exercise simultaneous violation and incomplete evidence.
- [x] 2.2 Trace an allowed import, forbidden direction, internal import, context-only cycle and bound metric. Walk owner, former-owner, owner-API and multi-target helper writes through the actor and dataset map. Include an unsupported access path and missing or ambiguous ownership. State the expected evidence and blocking reason.
- [x] 2.3 Trace a single backend public guarantee through a fresh schema, generated client, compatibility comparison and consumer typecheck. Exercise stale generated files, a breaking field used by the client and a break outside the client's coverage and a version transition with both an approved change and a second break. Check retirement with a still-supported caller and with missing transition evidence. Identify any limits of the selected reference tools.

## 3. Exercise the change lifecycle

- [x] 3.1 Carry a synthetic obligation through a functional delta, review, approval, Apply and conformance. Show exact design and contract references, a transitive reference change, unrelated and editorial edits, a material edit, an uncertain edit and a new out-of-scope promise in the same feature. Exercise a second checkpoint after authorized work, once before and once after the new promise was implemented. Challenge late approvals and a history rewrite that loses the pre-Apply checkpoint. Exercise an ordinary warning disposition and a semantic deviation corrected after review.
- [x] 3.2 Walk the acceptance, sync and archive gates with stale and current model values. Demonstrate which evidence survives receipt-only and archive-only changes, and which input changes require rerunning checks. Verify the decision, versioned model and verdict are locatable after relocation. Distinguish native advisory guidance from the Harness verdict.

## 4. Review the Phase 3 delivery

- [x] 4.1 Have an independent reviewer trace all capability scenarios to the design and worked records. Record the reviewed revision, observed checks, expected future runtime behavior and remaining limitations. Present the reviewed architecture and the scope of the next implementation milestone to the maintainer for acceptance.

After maintainer acceptance, sync the affected records, archive the change and verify the canonical specifications and evidence links from their final locations.
