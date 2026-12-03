"""Reproduce the Phase 3 receipt walkthrough in an isolated Git repository."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile


CHANGE = Path("openspec/changes/receipt-title")
DECISIONS = Path("architecture/decisions/receipt-title")


def exercise(root, check_handler):
    env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
    env.update(
        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
        GIT_AUTHOR_NAME="Fixture", GIT_COMMITTER_NAME="Fixture",
        GIT_AUTHOR_EMAIL="fixture@example.invalid", GIT_COMMITTER_EMAIL="fixture@example.invalid",
        GIT_AUTHOR_DATE="2026-12-01T00:00:00Z", GIT_COMMITTER_DATE="2026-12-01T00:00:00Z",
    )

    def run(*args):
        return subprocess.check_output(args, cwd=root, env=env, text=True).strip()

    def write(path, content):
        file = root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content, encoding="utf-8")

    def record(path, value):
        write(path, json.dumps(value, indent=2, sort_keys=True) + "\n")

    revisions = {}

    def commit(label, message):
        run("git", "add", "--all")
        run("git", "-c", "commit.gpgsign=false", "commit", "-qm", message)
        revisions[label] = run("git", "rev-parse", "HEAD")
        return revisions[label]

    run("git", "init", "-q", "--template=", "-b", "fixture", "--object-format=sha1")
    write("openspec/config.yaml", "schema: spec-driven\n")
    model_path = Path("architecture/model.json")
    model = {"owner": "Loans", "operation": "checkout", "guarantees": ["receiptId"]}
    record(model_path, model)
    record(".architecture/budget.json", {
        "scope": "api/catalog.ts", "metric": "distinct-importing-modules",
        "unit": "modules", "comparison": ">", "threshold": 0, "severity": "warning",
    })
    write("api/catalog.ts", "export const canLend = (b) => !b.withdrawn && !b.reserved\n")
    write("api/loans.ts", "export const receipt = id => ({receiptId: id})\n")
    base = commit("B", "Initial accepted library model")

    write(CHANGE / ".openspec.yaml", "schema: spec-driven\ncreated: 2026-12-01\n")
    write(CHANGE / "proposal.md", "# Proposal\n\nReturn the title with the receipt.\n")
    write(CHANGE / "design.md", "# Design\n\n## Ownership\nLoans owns receipts. Catalog owns titles and eligibility.\n\n## Checkout\nAsk Catalog for the title and eligibility. Refusal prevents checkout. Return string receiptId and title.\n")
    write(CHANGE / "specs/receipt-response/spec.md", """# Receipt response

## Purpose

Give a successful caller the receipt identifier and the title for this checkout.

## ADDED Requirements

### Requirement: Receipt title
Checkout SHALL return the receipt identifier and the title supplied by Catalog.

#### Scenario: An eligible title
- **WHEN** Catalog permits checkout
- **THEN** Loans returns the receipt identifier and title.
""")
    write(CHANGE / "tasks.md", "# Tasks\n\n- [ ] 1.1 Return the approved receipt.\n")
    contract = {
        "operations": {"checkout": {"success": {"$ref": "#/$defs/Receipt"}}, "status": {"description": "Health"}},
        "$defs": {
            "Receipt": {"type": "object", "required": ["receiptId", "title"], "properties": {
                "receiptId": {"type": "string"}, "title": {"$ref": "#/$defs/Title"}}},
            "Title": {"type": "string"},
        },
    }
    record(CHANGE / "contract.json", contract)
    design = commit("D", "Propose design and selected response definitions")
    review = {"role": "independent design reviewer", "reviewed": design, "verdict": "ready",
              "reason": "Catalog owns title and eligibility. Loans composes the response."}
    record(DECISIONS / "design-review.json", review)
    reviewed = commit("R", "Review feature obligations")
    approval = {
        "decision": "approved", "role": "maintainer", "designCommit": design, "reviewCommit": reviewed,
        "change": "receipt-title", "reason": "Return the title in one call while keeping eligibility in Catalog.",
        "parts": {"design.md": ["Ownership", "Checkout"],
                  "specs/receipt-response/spec.md": ["Receipt title"], "contract.json": [
            "/operations/checkout/success", "/$defs/Receipt", "/$defs/Title"]},
    }
    record(DECISIONS / "approval.json", approval)
    checkpoint = commit("P", "Approve the reviewed obligations before implementation")
    assert run("git", "diff", "--name-only", base, checkpoint, "--", "api") == ""

    write("api/loans.ts", "export const receipt = (id, book) => !book.withdrawn ? {receiptId: id, title: book.title} : null\n")
    wrong = commit("I1", "Return the title with a local eligibility decision")
    record(DECISIONS / "review-1.json", {
        "implementation": wrong, "checkpoint": checkpoint, "verdict": "hold",
        "locations": ["api/loans.ts:1", "api/catalog.ts:1"], "reason": "Loans accepts a reserved book.",
    })
    commit("V1", "Hold acceptance for a duplicated eligibility rule")
    write("api/catalog.ts", """type Book = {withdrawn: boolean, reserved: boolean, title: string}
export function lookup(book: Book) {
  if (typeof book?.title !== "string" || typeof book.withdrawn !== "boolean" || typeof book.reserved !== "boolean") {
    throw new TypeError("Invalid catalog record")
  }
  return {allowed: !book.withdrawn && !book.reserved, title: book.title}
}
""")
    write("api/loans.ts", """import {lookup} from "./catalog.ts"
export function receipt(id: string, book: Parameters<typeof lookup>[0]) {
  if (typeof id !== "string") throw new TypeError("Invalid receipt ID")
  const result = lookup(book)
  return result.allowed ? {receiptId: id, title: result.title} : null
}
""")
    write(CHANGE / "tasks.md", "# Tasks\n\n- [x] 1.1 Return the approved receipt.\n")
    impl = commit("I2", "Delegate eligibility and title to Catalog")
    if check_handler:
        run("node", "--input-type=module", "-e", """
import assert from "node:assert/strict"
import {receipt} from "./api/loans.ts"
const book = {title: "Example", withdrawn: false, reserved: false}
assert.deepEqual(receipt("r1", book), {receiptId: "r1", title: "Example"})
assert.equal(receipt("r1", {...book, reserved: true}), null)
assert.throws(() => receipt("r1", {...book, title: null}), TypeError)
assert.throws(() => receipt(7, book), TypeError)
""")
        print("Corrected handler: allowed, reserved, null-title and numeric-ID cases passed.")
    record(DECISIONS / "evidence.json", {
        "kind": "synthetic worked result", "implementation": impl, "codeTree": run("git", "rev-parse", impl + ":api"),
        "expected": ["reserved title refused", "allowed result has string receiptId and title",
                     "null title rejected", "numeric receipt ID rejected"],
        "mechanicalExit": 0, "policyBase": base, "warnings": [{
            "id": "W1", "binding": ".architecture/budget.json", "scope": "api/catalog.ts",
            "metric": "distinct-importing-modules", "unit": "modules", "comparison": ">",
            "threshold": 0, "value": 1, "severity": "warning", "sources": ["api/loans.ts"],
        }],
    })
    evidence = commit("E", "Record worked evidence for the corrected implementation")
    record(DECISIONS / "verdict.json", {
        "role": "independent conformance reviewer", "implementation": impl, "evidence": evidence,
        "approval": checkpoint, "verdict": "conforms",
        "warnings": {"W1": "An additional allowed reader raises fan-in. The owning operation and its guarantees are intact."},
    })
    verdict = commit("V2", "Review implementation and dispose of the ordinary warning")
    record(DECISIONS / "acceptance.json", {"role": "maintainer", "decision": "accepted", "verdict": verdict})
    accepted = commit("A", "Accept the reviewed feature")
    assert json.loads((root / model_path).read_text())["guarantees"] == ["receiptId"]
    model.update(guarantees=["receiptId", "title"], titleOwner="Catalog", eligibilityOwner="Catalog",
                 boundary="Loans obtains the title and decision through Catalog.lookup",
                 reason="Avoid a second request for the title.",
                 approval=checkpoint, verdict=verdict, acceptance=accepted)
    record(model_path, model)
    sync = commit("S", "Sync the accepted receipt guarantee to the project model")
    record(CHANGE / "model-sync.json", {
        "change": "receipt-title", "model": {"commit": sync, "path": str(model_path)},
        "decisionsDirectory": str(DECISIONS),
    })
    commit("X", "Link the change to the exact synced model before archival")
    run("openspec", "archive", "receipt-title", "--yes")
    archived, = (root / "openspec/changes/archive").glob("*-receipt-title")
    final = commit("Z", "Archive the feature and synchronize the canonical requirement")
    run("openspec", "validate", "--all", "--strict")
    canonical = (root / "openspec/specs/receipt-response/spec.md").read_text()
    delta = (archived / "specs/receipt-response/spec.md").read_text()
    assert canonical.split("## Requirements", 1)[1].strip() == delta.split("## ADDED Requirements", 1)[1].strip()
    locator = json.loads((archived / "model-sync.json").read_text())
    target = locator["model"]
    run("git", "merge-base", "--is-ancestor", target["commit"], final)
    synced_model = json.loads(run("git", "show", f"{target['commit']}:{target['path']}"))
    assert synced_model["guarantees"] == ["receiptId", "title"] and synced_model["titleOwner"] == "Catalog"
    assert (synced_model["approval"], synced_model["verdict"], synced_model["acceptance"]) == (checkpoint, verdict, accepted)
    assert run("git", "rev-parse", impl + ":api") == run("git", "rev-parse", final + ":api")
    assert run("git", "diff", "--name-only", impl, final, "--", "api") == ""
    for path in ["design.md", "contract.json"]:
        assert (archived / path).read_text().strip() == run("git", "show", f"{design}:{CHANGE}/{path}")
    for earlier, later in zip(list(revisions.values()), list(revisions.values())[1:]):
        run("git", "merge-base", "--is-ancestor", earlier, later)
    for name, revision in revisions.items():
        print(f"{name:3} {revision}")
    for name, field, expected in [("approval", "decision", "approved"), ("verdict", "verdict", "conforms"),
                                  ("acceptance", "decision", "accepted")]:
        revision = synced_model[name]
        path = Path(locator["decisionsDirectory"]) / (name + ".json")
        payload = json.loads(run("git", "show", f"{revision}:{path}"))
        assert payload[field] == expected
    print(f"Archived design and contract resolve at {archived.relative_to(root)}.")
    print("Model, approval, conformance and acceptance resolve at their cited revisions.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keep", type=Path, help="create a new directory and retain the fixture there")
    parser.add_argument("--check-handler", action="store_true", help="run the corrected handler cases with Node 24")
    args = parser.parse_args()
    if args.keep:
        args.keep.mkdir()
        exercise(args.keep.resolve(), args.check_handler)
    else:
        with tempfile.TemporaryDirectory() as work:
            exercise(Path(work), args.check_handler)
