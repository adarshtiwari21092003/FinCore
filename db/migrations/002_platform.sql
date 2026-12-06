CREATE TABLE IF NOT EXISTS app_users (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), customer_id UUID UNIQUE REFERENCES customers(id),
 email VARCHAR(255) NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 role VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER' CHECK(role IN ('CUSTOMER','ADMIN')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
 key VARCHAR(120) PRIMARY KEY, request_hash TEXT NOT NULL, response_json JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), actor_id UUID REFERENCES app_users(id), action VARCHAR(100) NOT NULL,
 entity_type VARCHAR(60) NOT NULL, entity_id UUID, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS payment_intents (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), customer_id UUID NOT NULL REFERENCES customers(id),
 amount NUMERIC(20,2) NOT NULL CHECK(amount > 0), currency CHAR(3) NOT NULL DEFAULT 'INR',
 status VARCHAR(20) NOT NULL DEFAULT 'CREATED' CHECK(status IN ('CREATED','SUCCEEDED','FAILED','CANCELLED')),
 idempotency_key VARCHAR(120) UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS webhook_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), provider_event_id VARCHAR(160) NOT NULL UNIQUE,
 event_type VARCHAR(100) NOT NULL, payload JSONB NOT NULL, signature_valid BOOLEAN NOT NULL,
 processed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS disputes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), transaction_id UUID NOT NULL REFERENCES ledger_transactions(id),
 reason TEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','UNDER_REVIEW','RESOLVED','REJECTED')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON ledger_transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhooks_created ON webhook_events(created_at DESC);

-- Posted ledger rows are append-only. Corrections must be compensating transactions.
CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Ledger entries are immutable; post a reversal instead'; END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ledger_entries_immutable ON ledger_entries;
CREATE TRIGGER ledger_entries_immutable BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();

CREATE OR REPLACE FUNCTION validate_ledger_transaction_balance() RETURNS trigger AS $$
DECLARE tx_id UUID; debit_total NUMERIC(20,2); credit_total NUMERIC(20,2); entry_count INT;
BEGIN
 tx_id := COALESCE(NEW.transaction_id, OLD.transaction_id);
 SELECT COUNT(*), COALESCE(SUM(amount) FILTER(WHERE entry_type='DEBIT'),0),
        COALESCE(SUM(amount) FILTER(WHERE entry_type='CREDIT'),0)
 INTO entry_count, debit_total, credit_total FROM ledger_entries WHERE transaction_id=tx_id;
 IF entry_count < 2 OR debit_total <> credit_total THEN
   RAISE EXCEPTION 'Ledger transaction % is not balanced', tx_id;
 END IF;
 RETURN NULL;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ledger_balance_check ON ledger_entries;
CREATE CONSTRAINT TRIGGER ledger_balance_check AFTER INSERT ON ledger_entries
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_ledger_transaction_balance();
