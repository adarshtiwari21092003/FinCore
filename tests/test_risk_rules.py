import unittest
from decimal import Decimal
from datetime import datetime, timezone
from services.risk.main import Tx, analyze

class RiskRulesTest(unittest.TestCase):
    def test_high_amount_flag(self):
        tx = Tx(amount=Decimal('50000'), customer_id='demo-1', occurred_at=datetime.now(timezone.utc))
        self.assertIn('HIGH_AMOUNT_REVIEW', analyze(tx)['risk_flags'])
    def test_normal_transaction_has_no_flags(self):
        tx = Tx(amount=Decimal('100'), customer_id='demo-2', recent_transaction_count=1)
        self.assertEqual([], analyze(tx)['risk_flags'])
    def test_velocity_flag(self):
        tx = Tx(amount=Decimal('100'), customer_id='demo-3', recent_transaction_count=8)
        self.assertIn('HIGH_VELOCITY_REVIEW', analyze(tx)['risk_flags'])

if __name__ == '__main__': unittest.main()
