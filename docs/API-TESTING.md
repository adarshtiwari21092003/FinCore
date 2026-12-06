# API Testing Guide

Base URL: `http://localhost:5000/api/v1`. Use synthetic test identities only.

## Recommended Postman sequence

1. `POST /auth/register`
   ```json
   {"full_name":"Demo Sender","email":"sender@example.test","password":"DemoPass123!"}
   ```
   Save `data.token`, `data.refreshToken` and `data.user.email`.
2. `POST /wallets` with Bearer access token and body `{ "currency": "INR" }`. Save `data.id` as the source wallet.
3. `POST /wallets/{sourceWalletId}/demo-credit` with header `Idempotency-Key: credit-demo-001` and body `{ "amount": "500.00" }`.
4. Register a second demo user and create their INR wallet. Save the recipient wallet ID.
5. `POST /beneficiaries` as sender with `{ "display_name":"Demo Recipient", "account_reference":"<recipient-wallet-id>", "currency":"INR" }`.
6. `POST /transfers` as sender with header `Idempotency-Key: transfer-demo-001` and body:
   ```json
   {"from_wallet_id":"<source-wallet-id>","to_wallet_id":"<recipient-wallet-id>","amount":"125.50","description":"Classroom transfer"}
   ```
   Re-send the identical request with the same key to receive the prior result. Reusing the key with a different request must return HTTP 409.
7. `GET /wallets` and `GET /transactions` to confirm ledger-derived balances and transaction history.
8. `POST /transactions/{transactionId}/reverse` to post a compensating reversal. Ledger rows are not edited or deleted.
9. `POST /auth/mfa/setup`, then `POST /auth/mfa/verify` with the returned demo code. Log in again: first request returns an MFA challenge; submit the returned code as `mfa_code` to complete login.
10. `POST /auth/refresh` with the refresh token. Save the new pair; the previous refresh token must no longer work.
11. `POST /auth/password-reset/request` with account email, then `POST /auth/password-reset/confirm` with `token` and `new_password`. The demo token is returned in the response only for local learning.

## Automated smoke test
With PostgreSQL migrated and API running:

```powershell
cd .\apps\api
npm run smoke
```

The smoke test creates unique synthetic records and exercises registration, wallets, demo credit, beneficiary management, transfer, idempotency replay, balance checks, reversal, MFA, refresh rotation and password reset. It does not clean up those synthetic rows.

## Important checks
- Transfers must be same-currency and the sender must own the source wallet.
- A transfer must fail with HTTP 409 when funds are insufficient.
- Every transfer/reversal/demo-credit must be balanced in the ledger.
- Repeating a request with the same idempotency key and same payload must not post a second transaction.
- Reusing an idempotency key with a different payload must return HTTP 409.
- Customer A must not read or modify Customer B's wallet/beneficiary records.
