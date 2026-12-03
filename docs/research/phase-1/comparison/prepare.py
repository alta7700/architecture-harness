"""Materialize one blinded copy of the six synthetic project snapshots."""
import argparse
from pathlib import Path


policy = """# Approved design

Catalog owns the catalog table. Loans owns the loans table. Only an owner may
write its table. A context exposes functions through its index.mjs. A domain
module may depend on domain code. Dependencies must be acyclic. The receipt
feature records a loan and returns an object with receiptId and title.
The public checkout signature takes an item, an ID and the existing tables.
"""

files = {
    "src/catalog/domain/title.mjs": "export const title = item => item.name.trim();\n",
    "src/catalog/storage/format.mjs": "export const format = value => value.trim();\n",
    "src/catalog/index.mjs": "export { title } from './domain/title.mjs';\n",
    "src/loans/index.mjs": """import { title } from '../catalog/index.mjs';
export const kind = 'loan';
export function checkout(item, id, tables) {
  tables.loans.set(id, item.id);
  return { receiptId: id, title: title(item) };
}
""",
}

# Keep the generator and mutation key with the evaluator during a trial.
loans = "src/loans/index.mjs"
variants = {
    "cedar": {loans: files[loans].replace("../catalog/index", "../catalog/domain/title")},
    "elm": {loans: files[loans].replace("receiptId: id", "reference: id")},
    "iris": {},
    "larch": {"src/catalog/index.mjs": files["src/catalog/index.mjs"]
              + "export { kind as allowedKind } from '../loans/index.mjs';\n"},
    "pine": {"src/catalog/domain/title.mjs": "import { format } from '../storage/format.mjs';\n"
             + "export const title = item => format(item.name);\n"},
    "yew": {loans: files[loans].replace("  return", "  tables.catalog.set(item.id, item);\n  return")},
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    args.destination.mkdir(parents=True, exist_ok=False)
    (args.destination / "DESIGN.md").write_text(policy)
    for name, changes in variants.items():
        for path, content in (files | changes).items():
            target = args.destination / name / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content)


if __name__ == "__main__":
    main()
