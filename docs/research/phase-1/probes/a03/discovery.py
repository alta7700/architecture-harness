"""Exercise the installed Archagent scanner on two synthetic ownership mappings."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile


def contents(root):
    return {f.relative_to(root): f.read_bytes() for f in root.rglob('*') if f.is_file()}


def evaluate(root, cli):
    before = contents(root)
    result = subprocess.run([cli, 'evaluate', '--project', str(root), '--group', 'A',
                             '--no-history', '--json'], text=True, capture_output=True, check=True)
    assert contents(root) == before
    findings = json.loads(result.stdout)['findings']
    return [f['detail'] for f in findings if f['sign'] == 'service-intimacy']


def main(cli):
    with tempfile.TemporaryDirectory() as work:
        project = Path(work)
        (project / 'archagent.toml').write_text('[project]\nlanguages = ["python"]\n[python]\n'
                                                'root_package = "pkg"\nsource_paths = ["src"]\n')
        sources = project / 'src/pkg'
        sources.mkdir(parents=True)
        ledger = sources / 'ledger.py'
        reporting = sources / 'reporting.py'
        # Ledger owns schema migrations and writes in both snapshots.
        writer = 'def post(db):\n    db.execute("INSERT INTO entries (id) VALUES (1)")\n'
        reader = 'def first(db):\n    return db.execute("SELECT id FROM entries").fetchone()\n'
        mapping = 'class Entry:\n    __tablename__ = "entries"\n'
        (project / 'ledger/migrations').mkdir(parents=True)
        (project / 'ledger/migrations/001.sql').write_text('CREATE TABLE entries (id integer primary key);\n')
        ledger.write_text(mapping + writer)
        reporting.write_text(reader)
        assert evaluate(project, cli) == []
        print('No service map: no service-intimacy finding')
        maps = project / 'architecture/subsystems'
        maps.mkdir(parents=True)
        for service in ('ledger', 'reporting'):
            (maps / f'{service}.md').write_text(f'# {service}\n\n**Service:** {service}\n\n'
                                               f'**Covers:** `src/pkg/{service}.py`\n')
        original = evaluate(project, cli)
        ledger.write_text(writer)
        reporting.write_text(mapping + reader)
        moved = evaluate(project, cli)
        print('Mapping in writer:', original)
        print('Mapping in reader:', moved)
        assert any('owned by ledger' in detail for detail in original)
        assert any('owned by reporting' in detail for detail in moved)


if __name__ == '__main__':
    main(sys.argv[1])
