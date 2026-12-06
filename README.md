# FinCore — Digital Wallet & Ledger Platform (Educational Simulation)

FinCore is a local educational fintech project. It uses synthetic users and simulated wallet balances. It does **not** connect to banks, UPI, card networks, payment processors, or real money. Do not use real banking credentials or personal financial data.

## Included features

- React + Vite dashboard with registration, login, wallet view, transaction history, transfer form, beneficiary form, security settings and password-reset simulation.
- Express + TypeScript API with Customer CRUD, health checks, authentication and account-scoped wallet APIs.
- PostgreSQL schema/migrations and Docker Compose for PostgreSQL 16 + Redis 7.
- Double-entry ledger with decimal amounts, immutable ledger entries, deferred balanced-transaction validation and compensating reversals.
- Wallet-to-wallet same-currency transfers with row locks, transaction boundaries and idempotency keys.
- Capped synthetic wallet funding endpoint for local testing (INR 10,000 per request).
- Beneficiary create/list/update/delete.
- Short-lived JWT access tokens, opaque refresh tokens with rotation/revocation, MFA simulation and password-reset simulation.
- Audit events, simulated payment intents, signed demo webhook ingestion and a basic dashboard aggregation endpoint.
- FastAPI risk-flag service (decision-support demo only), Python Decimal calculation helpers, Python tests, API smoke-test script and GitHub Actions CI.
- Financial incident tabletop scenario and evidence template (`docs/INCIDENT-SIMULATION.md`).
- OpenAPI reference and PowerShell database backup/restore-check scripts.

## Requirements

- Node.js 20+ (Node 22 or 24 recommended)
- Docker Desktop with Linux containers enabled, or PostgreSQL 16 and Redis 7 installed locally
- Python 3.11+ for the optional risk service/tests

## Windows setup (PowerShell)

1. Extract the ZIP to a new folder, for example `C:\Users\YourName\Downloads\FinCore`.
2. In the project root, copy the template and edit the values locally:
   ```powershell
   Copy-Item .env.example .env
   ```
   Set unique local values for `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET` (at least 32 random characters) and `WEBHOOK_SECRET`. Never share `.env` or commit it.
3. Start the local services:
   ```powershell
   docker compose up -d
   docker compose ps
   ```
4. Open Terminal 1 and run the API:
   ```powershell
   cd .\apps\api
   npm install
   npm run migrate
   npm run dev
   ```
   API: `http://localhost:5000`.
5. Open Terminal 2 and run the dashboard:
   ```powershell
   cd .\apps\web
   npm install
   npm run dev
   ```
   Dashboard: `http://localhost:5173`.
6. Register a synthetic demo account. Create a wallet, add capped demo funds, then register a second synthetic account and create a wallet to test a transfer between the two wallet IDs.

Keep Docker, API and web terminals running while using the dashboard.

## Database migrations

`npm run migrate` (from `apps/api`) applies migrations in order and tracks them in `schema_migrations`. It also detects an already-created initial customer schema. Migrations are designed to be rerunnable, but back up local data before changing database schemas. Never use `docker compose down -v` unless you intentionally want to delete local database volumes.

## Main API routes

Base URL: `http://localhost:5000/api/v1`. Send JSON with `Content-Type: application/json` and use `Authorization: Bearer <access-token>` for protected routes.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | API/database health |
| POST, GET, GET `/:id`, PUT `/:id`, DELETE `/:id` | `/customers` | Starter Customer CRUD (unauthenticated classroom compatibility) |
| POST | `/auth/register` | Create synthetic user/customer |
| POST | `/auth/login` | Login; MFA challenge returned when enabled |
| POST | `/auth/refresh` | Rotate refresh token |
| POST | `/auth/logout` | Revoke refresh token |
| GET | `/auth/me` | Current user/security status |
| POST | `/auth/mfa/setup`, `/auth/mfa/verify`, `/auth/mfa/disable` | MFA simulation |
| POST | `/auth/password-reset/request`, `/auth/password-reset/confirm` | Password-reset simulation |
| POST, GET | `/wallets` | Create/list own wallets |
| POST | `/wallets/:id/demo-credit` | Add synthetic test funds; max ₹10,000 per call; requires `Idempotency-Key` |
| GET | `/wallets/:id/statement` | Own wallet statement |
| POST, GET, PATCH `/:id`, DELETE `/:id` | `/beneficiaries` | Manage own beneficiaries |
| POST | `/transfers` | Atomic same-currency wallet transfer; requires `Idempotency-Key` |
| GET | `/transactions` | Own ledger transactions |
| POST | `/transactions/:id/reverse` | Post compensating reversal |
| POST | `/payment-intents` | Create simulated payment intent |
| POST | `/webhooks/demo` | Verify/record signed demo webhook |
| GET | `/dashboard` | User dashboard totals |
| GET | `/admin/audit` | Admin-only audit log |

See `docs/openapi.yaml` and `docs/API-TESTING.md` for request details and a working test sequence.

## End-to-end smoke test

Start Docker, apply migrations, and keep the API running. In another PowerShell window:

```powershell
cd .\apps\api
npm run smoke
```

The script creates synthetic test accounts and verifies registration, wallets, demo funding, beneficiary creation/deletion, transfer, idempotency replay, balance, reversal, MFA, refresh rotation and password reset. It leaves synthetic test records in the local database; use a disposable local database if you want to remove them afterward.

## Risk service and Python tests

```powershell
cd .\services\risk
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

From the project root, run the included rule tests:

```powershell
python -m unittest discover -s tests -v
```

The risk service emits illustrative review flags only. It is not a fraud verdict, credit score, or automated denial system.

## Backup and restore validation

With Docker running and `.env` configured:

```powershell
.\scripts\backup.ps1
.\scripts\restore-check.ps1
```

The restore-check script restores into a separate test database; it does not overwrite the configured development database. Review the scripts before running them in a customized environment.

## Security and deployment boundary

This is a local classroom simulation, **not a production financial service**. The demo MFA and password-reset endpoints return one-time codes/tokens in API responses so a learner can test the flows; production systems must deliver them through verified channels. There is no real KYC, bank integration, payment settlement, regulatory compliance, hardware-backed key management, managed secrets service, external monitoring or disaster-recovery guarantee. Customer CRUD remains unauthenticated for compatibility with starter Postman exercises and must not be exposed publicly. Do not deploy this project to the public internet or use it to hold/process real funds.

Before any real deployment, it would require independent security review, threat modelling, rate limiting, verified email/phone delivery, hardened MFA, managed secrets, TLS, authorization review, immutable external audit storage, observability, backups/restore drills, compliance and payment-provider integration. The included CI is a code-quality starter, not a production deployment pipeline.
