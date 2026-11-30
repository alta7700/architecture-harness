# Tasks

Start these tasks after the maintainer explicitly approves the independently reviewed design and obligations for this change.

## 1. Publish the policy

- [x] 1.1 Write the versioned rule catalog and parse it. Check that IDs are unique, all required fields are populated, and each rule identifies its applicability, evidence and consequence.
- [x] 1.2 Write the maintainer guide. Trace one project binding from a shared rule to the owning context and evidence. Show the amendment authority, a one-change exception, denial of automatic carryover and the greenfield foreign-write rule.

## 2. Verify the cases

- [x] 2.1 Walk through owner, public-API, foreign and unresolved-target writes, including the former owner's write after an ownership change. Record the expected CI verdict for each and distinguish fixture expectations from reproduced checks.
- [x] 2.2 Cover dependency direction, an internal import, a cycle, an ordinary warning, an initial approved hard limit and missing checker evidence. Separately test threshold promotion with neither prerequisite, calibration only, approval only and both present. Give the expected verdict and authority for each.
- [x] 2.3 Map the data owner, operation boundary and public guarantees in a worked approval to the affected parts and versions of the design and contract. Show an unrelated edit, justified editorial equivalence, a new public outcome and unresolved doubt. Exercise conformance and model sync with a duplicated business rule example.

## 3. Review the Constitution

- [ ] 3.1 Have an independent reviewer apply the catalog to the worked cases, verify the links to the accepted decisions and record any corrections or unresolved disagreement.
- [ ] 3.2 Deliver the policy revision, evidence and conformance verdict to the maintainer for acceptance. Identify the design questions passed to Phase 3.

After acceptance, sync the affected records, archive the change and verify the resulting spec and links.
