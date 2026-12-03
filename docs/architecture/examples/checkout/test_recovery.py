"""Run directly with Python 3.11+ from any working directory."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier, Event
import unittest

from owners import Checkout, Orders, Warehouse


class LostReply(Exception):
    pass


class Recovery(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.order_db = root / 'orders.db'
        self.stock_db = root / 'stock.db'
        self.orders = Orders(self.order_db)
        self.warehouse = Warehouse(self.stock_db)
        self.orders.install()
        self.warehouse.install(10)
        self.neighbor = self.warehouse.reserve('other-attempt', 2)
        self.attempt = 'checkout-42'
        self.orders.begin(self.attempt, 3)

    def restart(self, **overrides):
        warehouse = Warehouse(self.stock_db)
        operations = dict(lookup=warehouse.decision, reserve=warehouse.reserve, release=warehouse.release)
        return Checkout(Orders(self.order_db), **(operations | overrides))

    def stage(self):
        hold = self.warehouse.reserve(self.attempt, 3)
        self.assertTrue(self.orders.record_decision(hold))
        return hold['reservation']

    def assert_committed(self, reservation):
        self.assertEqual(self.orders.order(self.attempt), dict(attempt=self.attempt, reservation=reservation))
        self.assertEqual(self.warehouse.decision(self.attempt)['reservation'], reservation)
        self.assertEqual(self.warehouse.decision(self.attempt)['state'], 'active', 'committed order lost its hold')
        self.assertEqual(self.warehouse.release_count(reservation), 0)
        self.assertEqual(self.warehouse.available(), 5)
        self.assertEqual(self.warehouse.decision('other-attempt'), self.neighbor)

    def assert_released(self, reservation, calls):
        self.assertEqual(self.orders.attempt(self.attempt)['state'], 'failed')
        self.assertIsNone(self.orders.order(self.attempt))
        decision = self.warehouse.decision(self.attempt)
        self.assertEqual((decision['reservation'], decision['state']), (reservation, 'released'))
        self.assertEqual(self.warehouse.release_count(reservation), calls)
        self.assertEqual(self.warehouse.available(), 8)
        self.assertEqual(self.warehouse.decision('other-attempt'), self.neighbor)

    def test_confirmed_rollback_fences_late_writer_and_releases_only_this_hold(self):
        reservation = self.stage()
        with self.assertRaises(InterruptedError):
            with self.orders.order_write(self.attempt):
                raise InterruptedError('roll back staged order')
        self.assertIsNone(self.orders.order(self.attempt))
        self.restart().recover(self.attempt)
        with self.assertRaisesRegex(ValueError, 'fenced'):
            with self.orders.order_write(self.attempt):
                self.fail('late writer ran')
        self.assertEqual(self.warehouse.reserve(self.attempt, 3)['state'], 'released')
        self.assert_released(reservation, calls=1)

    def lost_commit_ack(self):
        with self.orders.order_write(self.attempt):
            pass
        raise LostReply('after order commit')

    def test_commit_with_lost_reply_keeps_original_hold(self):
        reservation = self.stage()
        with self.assertRaises(LostReply):
            self.lost_commit_ack()
        self.assertEqual(self.restart().recover(self.attempt), 'ordered')
        self.assert_committed(reservation)

    def test_eager_release_mutation_fails_the_same_committed_order_oracle(self):
        reservation = self.stage()
        try:
            self.lost_commit_ack()
        except LostReply:
            self.warehouse.release(reservation)  # Deliberately wrong lost-reply handler.
        self.restart().recover(self.attempt)
        with self.assertRaisesRegex(AssertionError, 'committed order lost its hold'):
            self.assert_committed(reservation)

    def test_recovery_with_active_order_writer_is_pending(self):
        reservation = self.stage()
        with self.orders.order_write(self.attempt):
            self.assertIsNone(self.orders.order(self.attempt))
            self.assertEqual(self.restart().recover(self.attempt), 'pending')
            self.assertEqual(self.warehouse.release_count(reservation), 0)
            self.assertEqual(self.warehouse.decision(self.attempt)['state'], 'active')
        self.assertEqual(self.restart().recover(self.attempt), 'ordered')
        self.assert_committed(reservation)

    def test_restart_after_reserve_committed_but_before_reply(self):
        def drop_reply(attempt, units):
            self.warehouse.reserve(attempt, units)
            raise LostReply('after reserve commit')
        with self.assertRaises(LostReply):
            self.restart(reserve=drop_reply).recover(self.attempt)
        reservation = self.warehouse.decision(self.attempt)['reservation']
        self.assertEqual(self.orders.attempt(self.attempt)['state'], 'reserving')
        self.assertEqual(self.restart().recover(self.attempt), 'ordered')
        self.assert_committed(reservation)

    def test_first_reserve_arrives_after_empty_lookup_and_races_retry(self):
        first_sent = Event()
        dispatch = Barrier(2, timeout=5)
        def first_request():
            first_sent.set()
            dispatch.wait()
            return self.warehouse.reserve(self.attempt, 3)
        def after_empty_lookup(attempt):
            self.assertIsNone(self.warehouse.decision(attempt))
            return None
        def retry(attempt, units):
            dispatch.wait()
            return self.warehouse.reserve(attempt, units)
        with ThreadPoolExecutor(max_workers=1) as pool:
            first = pool.submit(first_request)
            self.assertTrue(first_sent.wait(5))
            self.assertEqual(self.restart(lookup=after_empty_lookup, reserve=retry).recover(self.attempt), 'ordered')
            self.assert_committed(first.result(timeout=5)['reservation'])

    def test_release_failure_then_lost_release_ack_and_retry(self):
        reservation = self.stage()
        def unavailable(_reservation):
            raise ConnectionError('before release dispatch')
        def lost_reply(reservation_id):
            self.warehouse.release(reservation_id)
            raise LostReply('after release commit')
        with self.assertRaises(ConnectionError):
            self.restart(release=unavailable).recover(self.attempt)
        self.assertEqual(self.orders.attempt(self.attempt)['state'], 'releasing')
        self.assertEqual(self.warehouse.decision(self.attempt)['state'], 'active')
        with self.assertRaises(LostReply):
            self.restart(release=lost_reply).recover(self.attempt)
        self.restart().recover(self.attempt)
        self.restart().recover(self.attempt)
        self.assert_released(reservation, calls=2)

    def test_refusal_is_durable_and_attempt_cannot_change_cart(self):
        self.orders.begin('unavailable', 9)
        self.assertEqual(self.restart().recover('unavailable'), 'failed')
        self.warehouse.release(self.neighbor['reservation'])
        self.assertEqual(self.warehouse.reserve('unavailable', 9)['state'], 'refused')
        self.assertIsNone(self.orders.order('unavailable'))
        with self.assertRaisesRegex(ValueError, 'different items'):
            self.warehouse.reserve('unavailable', 1)
        with self.assertRaisesRegex(ValueError, 'different items'):
            self.orders.begin('unavailable', 1)


if __name__ == '__main__':
    unittest.main()
