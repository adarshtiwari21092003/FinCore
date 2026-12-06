
DO $$
DECLARE
  duplicate_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO duplicate_count
  FROM beneficiaries
  WHERE customer_id = '46943731-9169-495d-bb1d-e04aaacaeed6'
    AND lower(trim(account_reference)) = '3e4c1c4e-e915-4980-a2ba-2cd2b8a0bb51'
    AND upper(currency) = 'INR';

  IF duplicate_count = 2 THEN
    DELETE FROM beneficiaries
    WHERE id = 'd6f41f63-6c40-428d-9149-b9704bd7fb7d'
      AND customer_id = '46943731-9169-495d-bb1d-e04aaacaeed6';

  ELSIF duplicate_count <> 1 THEN
    RAISE EXCEPTION 'Unexpected beneficiary record count: %', duplicate_count;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_beneficiaries_customer_account_currency
ON beneficiaries (
  customer_id,
  lower(trim(account_reference)),
  upper(currency)
);
