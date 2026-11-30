"""Exercise old and new consumers, then restore and verify a synthetic snapshot."""
from pathlib import Path
import sqlite3
import tempfile


def run(folder):
    with sqlite3.connect(folder / 'live.db') as live:
        live.execute('CREATE TABLE receipts (id INTEGER PRIMARY KEY, title TEXT NOT NULL)')
        live.execute("INSERT INTO receipts (id, title) VALUES (1, 'issued')")
        live.commit()
        with sqlite3.connect(folder / 'snapshot.db') as backup:
            live.backup(backup)

        old_reader = 'SELECT title FROM receipts WHERE id = 1'
        live.execute('ALTER TABLE receipts ADD COLUMN label TEXT')
        live.execute('UPDATE receipts SET label = title')
        assert live.execute(old_reader).fetchone() == ('issued',)
        live.execute("INSERT INTO receipts (id, title) VALUES (2, 'later')")
        new_reader = 'SELECT COALESCE(label, title) FROM receipts ORDER BY id'
        assert live.execute(new_reader).fetchall() == [('issued',), ('later',)]
        print('Expanded schema: old and new readers pass, old writer passes')

        live.execute('ALTER TABLE receipts RENAME COLUMN title TO previous_title')
        live.commit()
        try:
            live.execute(old_reader)
        except sqlite3.OperationalError as error:
            assert 'no such column: title' in str(error)
            print('Contracted schema: old reader fails')
        else:
            raise AssertionError('The old reader unexpectedly worked')

    with sqlite3.connect(folder / 'snapshot.db') as backup, sqlite3.connect(folder / 'restored.db') as restored:
        backup.backup(restored)
        assert restored.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
        assert restored.execute(old_reader).fetchone() == ('issued',)
        assert restored.execute('SELECT id, title FROM receipts ORDER BY id').fetchall() == [(1, 'issued')]
        print('Restored database: integrity ok, old reader passes, post-backup row absent')


if __name__ == '__main__':
    print('SQLite', sqlite3.sqlite_version)
    with tempfile.TemporaryDirectory() as scratch:
        run(Path(scratch))
