import unittest
from decimal import Decimal
from services.financial_calculations.calculations import as_money, percentage_fee, simple_interest


class FinancialCalculationTests(unittest.TestCase):
    def test_money_rounds_half_up(self):
        self.assertEqual(Decimal("10.01"), as_money("10.005"))

    def test_percentage_fee(self):
        self.assertEqual(Decimal("2.50"), percentage_fee("100.00", "2.5"))

    def test_simple_interest(self):
        self.assertEqual(Decimal("50.00"), simple_interest("1000", "5", "1"))

    def test_rejects_negative_amount(self):
        with self.assertRaises(ValueError):
            as_money("-1")

    def test_rejects_excessive_rate(self):
        with self.assertRaises(ValueError):
            percentage_fee("100", "101")


if __name__ == "__main__":
    unittest.main()
