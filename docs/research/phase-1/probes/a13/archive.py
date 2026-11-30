"""Probe OpenSpec archive against two local copies of the public bootstrap."""
import hashlib
import subprocess
import tarfile
import tempfile
from io import BytesIO
from pathlib import Path


BOOTSTRAP = '572aec892ad329eeb92c58150f5d71ea2314b4ff'
CHANGE = 'research-engineering-harness'


def run(*args, cwd=None):
    return subprocess.check_output(args, cwd=cwd)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def exercise(root, snapshot, supply_receipt):
    with tarfile.open(fileobj=BytesIO(snapshot)) as archive:
        archive.extractall(root, filter='data')
    active = root / 'openspec' / 'changes' / CHANGE
    design = active / 'design.md'
    tasks = active / 'tasks.md'
    tasks.write_text(tasks.read_text().replace('- [ ]', '- [x]'))
    model = root / 'docs' / 'model.md'
    model.write_text('The current model has no reviewed research workflow.\n')
    before = digest(model)
    if supply_receipt:
        (active / 'acceptance.md').write_text(
            f'Synthetic maintainer and reviewer accepted design SHA-256 {digest(design)}.\n'
        )
    proposal = digest(active / 'proposal.md')
    revision = digest(design)
    run('openspec', 'archive', CHANGE, '--yes', cwd=root)
    archived, = (active.parent / 'archive').glob('*-' + CHANGE)
    assert not active.exists()
    assert digest(archived / 'design.md') == revision
    assert digest(archived / 'proposal.md') == proposal
    assert (archived / 'acceptance.md').is_file() == supply_receipt
    main = root / 'openspec/specs/research-evidence/spec.md'
    assert main.read_text().count('### Requirement:') == 6
    run('openspec', 'validate', '--all', '--strict', cwd=root)
    assert digest(model) == before
    link = '../../../../../docs/research/criteria.md'
    assert link in main.read_text() and not (main.parent / link).exists()
    print(f'receipt={supply_receipt}: archived, six main requirements, model unchanged, link unresolved')


def main():
    snapshot = run('git', 'archive', BOOTSTRAP, 'openspec', 'docs')
    with tempfile.TemporaryDirectory() as temp:
        for receipt in (True, False):
            root = Path(temp) / str(receipt)
            root.mkdir()
            exercise(root, snapshot, receipt)


if __name__ == '__main__':
    main()
