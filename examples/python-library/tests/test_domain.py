import unittest

from library.modules.lending.domain.issuance import Facts, Refusal, decide


class DecisionTest(unittest.TestCase):
    def test_change_only_permission(self) -> None:
        self.assertIsNone(decide(Facts(True, True, False)))
        self.assertEqual(decide(Facts(False, True, False)), Refusal.INELIGIBLE)

    def test_priority_and_availability(self) -> None:
        self.assertEqual(decide(Facts(False, False, False)), Refusal.INELIGIBLE)
        self.assertEqual(decide(Facts(True, False, False)), Refusal.MISSING)
        self.assertEqual(decide(Facts(True, True, True)), Refusal.UNAVAILABLE)
