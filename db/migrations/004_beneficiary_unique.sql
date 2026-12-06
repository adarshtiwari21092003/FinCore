CREATE UNIQUE INDEX IF NOT EXISTS uq_beneficiaries_customer_account_currency
ON beneficiaries (
    customer_id,
    lower(trim(account_reference)),
    upper(currency)
);