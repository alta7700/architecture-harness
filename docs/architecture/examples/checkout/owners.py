"""Two independent SQLite stores for the checkout recovery example."""

from contextlib import closing, contextmanager
import sqlite3
from uuid import uuid4


@contextmanager
def transaction(path, timeout=5.0):
    with closing(sqlite3.connect(path, timeout=timeout, isolation_level=None)) as db:
        db.row_factory = sqlite3.Row
        db.execute('BEGIN IMMEDIATE')
        with db:
            yield db


def read(path, query, parameters=()):
    with closing(sqlite3.connect(path)) as db:
        db.row_factory = sqlite3.Row
        row = db.execute(query, parameters).fetchone()
        return dict(row) if row is not None else None


class Warehouse:
    def __init__(self, path):
        self.path = path

    def install(self, units):
        with transaction(self.path) as db:
            db.execute('CREATE TABLE stock (available INTEGER NOT NULL CHECK (available >= 0))')
            db.execute('INSERT INTO stock VALUES (?)', (units,))
            db.execute('''CREATE TABLE decisions (attempt TEXT PRIMARY KEY, units INTEGER NOT NULL,
                reservation TEXT UNIQUE, state TEXT NOT NULL)''')
            db.execute('CREATE TABLE release_calls (reservation TEXT NOT NULL)')

    def decision(self, attempt):
        return read(self.path, 'SELECT * FROM decisions WHERE attempt = ?', (attempt,))

    def reserve(self, attempt, units):
        if units <= 0:
            raise ValueError('quantity must be positive')
        with transaction(self.path) as db:
            previous = db.execute('SELECT * FROM decisions WHERE attempt = ?', (attempt,)).fetchone()
            if previous is not None:
                if previous['units'] != units:
                    raise ValueError('attempt reused for different items')
                return dict(previous)
            held = db.execute('UPDATE stock SET available = available - ? WHERE available >= ?',
                              (units, units)).rowcount == 1
            reservation = str(uuid4()) if held else None
            state = 'active' if held else 'refused'
            db.execute('INSERT INTO decisions VALUES (?, ?, ?, ?)', (attempt, units, reservation, state))
            return dict(attempt=attempt, units=units, reservation=reservation, state=state)

    def release(self, reservation):
        with transaction(self.path) as db:
            hold = db.execute('SELECT units, state FROM decisions WHERE reservation = ?',
                              (reservation,)).fetchone()
            if hold is None:
                raise ValueError('unknown reservation')
            db.execute('INSERT INTO release_calls VALUES (?)', (reservation,))
            if hold['state'] == 'active':
                db.execute("UPDATE decisions SET state = 'released' WHERE reservation = ?", (reservation,))
                db.execute('UPDATE stock SET available = available + ?', (hold['units'],))

    def available(self):
        return read(self.path, 'SELECT available FROM stock')['available']

    def release_count(self, reservation):
        return read(self.path, 'SELECT COUNT(*) AS n FROM release_calls WHERE reservation = ?',
                    (reservation,))['n']


class Orders:
    def __init__(self, path):
        self.path = path

    def install(self):
        with transaction(self.path) as db:
            db.execute('''CREATE TABLE attempts (id TEXT PRIMARY KEY, units INTEGER NOT NULL,
                state TEXT NOT NULL, reservation TEXT UNIQUE)''')
            db.execute('CREATE TABLE orders (attempt TEXT PRIMARY KEY, reservation TEXT UNIQUE NOT NULL)')

    def begin(self, attempt, units):
        if units <= 0:
            raise ValueError('quantity must be positive')
        with transaction(self.path) as db:
            db.execute("INSERT INTO attempts VALUES (?, ?, 'reserving', NULL) ON CONFLICT(id) DO NOTHING",
                       (attempt, units))
            if db.execute('SELECT units FROM attempts WHERE id = ?', (attempt,)).fetchone()[0] != units:
                raise ValueError('attempt reused for different items')

    def attempt(self, attempt):
        return read(self.path, 'SELECT * FROM attempts WHERE id = ?', (attempt,))

    def order(self, attempt):
        return read(self.path, 'SELECT * FROM orders WHERE attempt = ?', (attempt,))

    def record_decision(self, decision):
        state = {'refused': 'failed', 'active': 'creating'}.get(decision['state'])
        with transaction(self.path) as db:
            attempt = db.execute('SELECT state, units FROM attempts WHERE id = ?',
                                 (decision['attempt'],)).fetchone()
            if attempt['units'] != decision['units']:
                raise ValueError('stock decision belongs to different items')
            if attempt['state'] != 'reserving':
                return False
            if state is None:
                raise ValueError('unexpected reservation state')
            db.execute('UPDATE attempts SET state = ?, reservation = ? WHERE id = ?',
                       (state, decision['reservation'], decision['attempt']))
            return state == 'creating'

    @contextmanager
    def order_write(self, attempt):
        with transaction(self.path) as db:
            row = db.execute('SELECT * FROM attempts WHERE id = ?', (attempt,)).fetchone()
            if row['state'] != 'creating':
                raise ValueError('order writer fenced')
            db.execute('INSERT INTO orders VALUES (?, ?)', (attempt, row['reservation']))
            db.execute("UPDATE attempts SET state = 'ordered' WHERE id = ?", (attempt,))
            yield  # The writer can still commit or roll back while the lock is held.

    def fence_unfinished(self, attempt):
        try:
            with transaction(self.path, timeout=0) as db:
                db.execute("UPDATE attempts SET state = 'releasing' WHERE id = ? AND state = 'creating'",
                           (attempt,))
        except sqlite3.OperationalError as error:
            if error.sqlite_errorcode != sqlite3.SQLITE_BUSY:
                raise
            return False
        return True

    def finish_release(self, attempt):
        with transaction(self.path) as db:
            db.execute("UPDATE attempts SET state = 'failed' WHERE id = ? AND state = 'releasing'", (attempt,))


class Checkout:
    def __init__(self, orders, lookup, reserve, release):
        self.orders = orders
        self.lookup = lookup
        self.reserve = reserve
        self.release = release

    def recover(self, attempt):
        record = self.orders.attempt(attempt)
        if record['state'] == 'reserving':
            decision = self.lookup(attempt) or self.reserve(attempt, record['units'])
            if self.orders.record_decision(decision):
                with self.orders.order_write(attempt):
                    pass
        elif record['state'] == 'creating':
            if not self.orders.fence_unfinished(attempt):
                return 'pending'
        record = self.orders.attempt(attempt)
        if record['state'] == 'releasing':
            self.release(record['reservation'])
            self.orders.finish_release(attempt)
        return self.orders.attempt(attempt)['state']
