from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

CENT = Decimal("0.01")


def as_money(value: str | int | Decimal) -> Decimal:
    """Parse a positive amount and round to two decimal places."""
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise ValueError("Amount must be a valid decimal") from None
    if not amount.is_finite() or amount <= 0:
        raise ValueError("Amount must be greater than zero")
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def percentage_fee(amount: str | int | Decimal, rate_percent: str | int | Decimal) -> Decimal:
    """Calculate a non-negative percentage fee, rounded to cents."""
    principal = as_money(amount)
    try:
        rate = Decimal(str(rate_percent))
    except (InvalidOperation, ValueError):
        raise ValueError("Fee rate must be a valid decimal") from None
    if not rate.is_finite() or rate < 0 or rate > 100:
        raise ValueError("Fee rate must be between 0 and 100")
    return (principal * rate / Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)


def simple_interest(principal: str | int | Decimal, annual_rate_percent: str | int | Decimal,
                    years: str | int | Decimal) -> Decimal:
    """Calculate illustrative simple interest; no compounding or real account use."""
    base = as_money(principal)
    try:
        rate = Decimal(str(annual_rate_percent))
        duration = Decimal(str(years))
    except (InvalidOperation, ValueError):
        raise ValueError("Rate and duration must be valid decimals") from None
    if not rate.is_finite() or rate < 0 or rate > 100:
        raise ValueError("Annual rate must be between 0 and 100")
    if not duration.is_finite() or duration < 0:
        raise ValueError("Duration cannot be negative")
    return (base * rate * duration / Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)
