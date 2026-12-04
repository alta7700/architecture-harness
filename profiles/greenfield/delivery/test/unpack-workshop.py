"""Materialize ordinary files from the workshop's release into a new target directory."""
from pathlib import Path, PurePosixPath
import shutil
import sys
import tarfile

archive, destination = map(Path, sys.argv[1:])
destination.mkdir()
with tarfile.open(archive, 'r:') as release:
    for member in release:
        name = PurePosixPath(member.name)
        if name.is_absolute() or '..' in name.parts:
            raise ValueError(f'Invalid release member {name}')
        path = destination / name
        if member.isdir():
            path.mkdir(parents=True, exist_ok=True)
        elif member.isfile():
            path.parent.mkdir(parents=True, exist_ok=True)
            with release.extractfile(member) as source, path.open('xb') as target:
                shutil.copyfileobj(source, target)
        else:
            raise ValueError(f'Expected a regular release file or directory at {name}')
for required in ['service.cjs', 'scripts/migrate.mjs', 'db/schema.sql', 'openapi.json', 'desk/index.html']:
    if not (destination / required).is_file():
        raise ValueError(f'Missing release content {required}')
