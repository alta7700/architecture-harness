"""Give the trusted discovery parent a private, short-lived native database."""

import os
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path[:0] = [str(here), str(here.parent / "python/worker")]
from cluster import cluster

with cluster() as db:
    result = subprocess.run(
        [os.environ["NODE_BINARY"], here.parent / "discovery/cli.mjs", *sys.argv[1:]],
        check=False,
        env=dict(
            os.environ,
            AH_DISCOVERY_USER="runner",
            AH_DISCOVERY_PORT=str(db.port),
            AH_DISCOVERY_PASSWORD=db.secrets["runner"],
        ),
    )
sys.exit(result.returncode)
