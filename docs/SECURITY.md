# Security Notes — FinCore Simulation

## Intended boundary
FinCore is for local learning with synthetic identities and simulated balances only. It is not a bank, payment processor, stored-value product, or production-ready financial service. Do not expose it to the public internet or enter real personal/banking information.

## Implemented demo controls
- Passwords are hashed with bcrypt.
- Access JWTs expire after 15 minutes.
- Opaque refresh tokens are stored as SHA-256 hashes, expire after seven days, rotate on refresh and can be revoked on logout/password reset.
- MFA is a one-time six-digit simulation code with a ten-minute expiry. The demo code is returned by the API for local testing; this is intentionally unsuitable for production.
- Password-reset tokens are random, stored as hashes, expire after 15 minutes, are single-use, and revoke existing refresh tokens when consumed. The token is returned in the API response for local testing only.
- Protected wallet/beneficiary/transaction queries are scoped to the authenticated customer.
- Transfers lock wallet rows, run in a database transaction, enforce same currency, check available balance and require an idempotency key.
- Idempotency requests are serialized with transaction-scoped PostgreSQL advisory locks.
- Ledger entries are append-only; corrections use compensating reversal transactions.
- A deferred database constraint validates that each ledger transaction has at least two entries and equal debit/credit totals.
- Demo funding is capped at INR 10,000 per request and creates balanced entries against a platform clearing account.
- Webhook demo signatures use HMAC-SHA256 and constant-time comparison; provider event IDs are deduplicated.
- Audit events are written for wallet creation, demo credits, transfers and reversals.

## Local configuration
- Keep `.env` private and out of Git/ZIP sharing. `.env.example` contains placeholders only.
- Set unique random `JWT_SECRET`, `WEBHOOK_SECRET`, database and Redis passwords.
- Bind local database/cache ports to loopback only (the Compose file does this).
- Never paste secrets into issue trackers, chat messages, screenshots or source files.

## Known limitations
- MFA/reset codes are returned to callers rather than sent through a verified channel.
- No rate limiting, email verification, phone verification, KYC, fraud decisioning, production secrets manager, TLS termination, WAF, external SIEM or managed key service is included.
- Customer CRUD routes remain unauthenticated for the original classroom exercises.
- Access JWTs remain valid until expiry after refresh-token revocation; the access-token lifetime is 15 minutes.
- Admin promotion is a local database operation documented for testing; do not expose administrative controls publicly.
- The risk service is illustrative decision support and must not automatically reject users or transactions.

## Before any real deployment
A qualified team must perform threat modelling and independent security review, implement verified MFA/reset delivery, rate limits and abuse controls, TLS, secrets management, strict customer/admin authorization, external audit retention, monitoring/alerting, tested backup restoration, incident response and applicable legal/regulatory controls. This repository does not meet those requirements and must not process real funds.
