"""Exercise the three A05 boundary rules on isolated TypeScript source trees."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile


binary = Path(sys.argv[1]).absolute()
rules = {
    "forbidden": [
        {
            "name": "domain-direction",
            "severity": "error",
            "from": {"path": "/domain/"},
            "to": {"path": "/infra/"},
        },
        {
            "name": "context-public-api",
            "severity": "error",
            "from": {"path": "^src/([^/]+)/"},
            "to": {"path": "^src/[^/]+/(?!index\\.ts$)", "pathNot": "^src/$1/"},
        },
        {
            "name": "context-cycle",
            "severity": "error",
            "scope": "folder",
            "from": {"path": "^src/[^/]+$"},
            "to": {"path": "^src/[^/]+$", "circular": True},
        },
    ],
    "options": {"metrics": True},
}
clean = {
    "catalog/index.ts": 'export { price } from "./domain/pricing";',
    "catalog/domain/pricing.ts": "export const price: number = 1;",
    "catalog/infra/storage.ts": "export const storedPrice: number = 1;",
    "orders/index.ts": "export const order: number = 1;",
    "orders/quote.ts": 'export { price } from "../catalog/index";',
}
cases = [
    ("clean", {}, 0, None),
    ("direction", {"catalog/domain/pricing.ts": 'export { storedPrice as price } from "../infra/storage";'}, 1, "domain-direction"),
    ("internal", {"orders/quote.ts": 'export { price } from "../catalog/domain/pricing";'}, 1, "context-public-api"),
    ("cycle", {"catalog/customer.ts": 'export { order } from "../orders/index";'}, 2, "context-cycle"),
]

for case, mutation, exit_code, expected in cases:
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        (root / "rules.json").write_text(json.dumps(rules))
        for name, source in {**clean, **mutation}.items():
            path = root / "src" / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_text(source + "\n")
        command = [str(binary), "--config", "rules.json", "--output-type", "err", "src"]
        result = subprocess.run(command, cwd=root, capture_output=True, text=True)
        output = result.stdout + result.stderr
        detected = sorted(rule["name"] for rule in rules["forbidden"] if rule["name"] in output)
        print(f"{case}: exit={result.returncode} rules={detected}")
        if result.returncode != exit_code or detected != ([expected] if expected else []):
            sys.exit(output or "Unexpected exit status")
