"""Exercise transaction boundaries with separate owner and consumer databases."""
import sqlite3


def count(db, table):
    return db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


def publish(owner, fail=False):
    with owner:
        owner.execute("INSERT INTO orders VALUES (1)")
        owner.execute("INSERT INTO outbox VALUES ('event-1', 0)")
        if fail:
            raise RuntimeError("crash before owner commit")


def deliver(consumer, event, fail=False):
    with consumer:
        receipt = consumer.execute("INSERT OR IGNORE INTO inbox VALUES (?, ?)", ('credit', event))
        if receipt.rowcount == 0:
            return 'duplicate'
        consumer.execute("INSERT INTO reservations VALUES (1)")
        if fail:
            raise RuntimeError("crash before consumer commit")
        return 'applied'


owner = sqlite3.connect(':memory:')
consumer = sqlite3.connect(':memory:')
owner.executescript('CREATE TABLE orders(id INTEGER PRIMARY KEY); CREATE TABLE outbox(event TEXT PRIMARY KEY, sent INTEGER);')
consumer.executescript('CREATE TABLE inbox(subscriber TEXT, event TEXT, PRIMARY KEY(subscriber, event)); CREATE TABLE reservations(id INTEGER);')
try:
    publish(owner, fail=True)
except RuntimeError:
    assert count(owner, 'orders') == count(owner, 'outbox') == 0
publish(owner)
assert count(owner, 'orders') == count(owner, 'outbox') == 1

# Delivery succeeded twice before the relay durably marked the outbox row as sent.
event, = owner.execute('SELECT event FROM outbox WHERE sent=0').fetchone()
try:
    deliver(consumer, event, fail=True)
except RuntimeError:
    assert count(consumer, 'inbox') == count(consumer, 'reservations') == 0
assert deliver(consumer, event) == 'applied'
assert deliver(consumer, event) == 'duplicate'
with owner:
    owner.execute('UPDATE outbox SET sent=1 WHERE event=?', (event,))
assert count(consumer, 'inbox') == count(consumer, 'reservations') == 1
print(f'SQLite {sqlite3.sqlite_version}: producer rollback 0/0, consumer rollback 0/0, replay 1 reservation')
