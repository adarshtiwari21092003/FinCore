# FinCore Project Checklist (verification snapshot)

FinCore is an educational simulation using synthetic accounts and balances only. This checklist distinguishes implemented code from locally verified runtime behavior.

## Implemented in source (not equivalent to production readiness)
- [x] Express + TypeScript API and React/Vite dashboard source
- [x] Customer CRUD starter endpoints
- [x] Registration/login with bcrypt and JWT
- [x] Refresh-token persistence, rotation and revocation (rotation update now targets the refresh-token row ID)
- [x] MFA setup/verify/disable simulation
- [x] Password-reset request/confirm simulation
- [x] Wallet create/list/statement and capped synthetic funding
- [x] Beneficiary create/list/update/delete
- [x] Same-currency wallet transfers with row locks and idempotency
- [x] Double-entry ledger, immutable entries, balanced-transaction constraint and compensating reversals
- [x] Simulated payment intents and signed demo webhook event ingestion (not a payment-provider integration)
- [x] Audit events and dashboard aggregation
- [x] FastAPI illustrative risk flags and Python unit tests
- [x] API smoke-test script, OpenAPI reference and setup/security docs
- [x] Docker Compose for local PostgreSQL and Redis
- [x] GitHub Actions starter CI
- [x] Local backup and separate-database restore-check scripts
- [x] Financial incident tabletop scenario and evidence template

## Verification performed in this build workspace
- [x] API TypeScript type-check
- [x] API TypeScript production build
- [x] Python unit tests (8 tests across risk rules and financial calculations)
- [ ] Frontend production build (could not install web dependencies in this isolated build environment)
- [ ] PostgreSQL migrations against a live database (Docker is unavailable in this build environment)
- [ ] API live smoke test against PostgreSQL
- [ ] Browser end-to-end test

## Fifteen-assessment coverage
See `ASSESSMENT-MATRIX.md`. Several assessments are starter/partial only; this archive must not be represented as fully completing all 15 assessments.

## Not included / not suitable for production
- [ ] Real bank, UPI, card or payment-provider integration
- [ ] Real-money settlement, custody or regulated financial operations
- [ ] Production MFA/email/SMS delivery, KYC or identity verification
- [ ] Production deployment, compliance certification or independent security audit
- [ ] Managed secrets, external monitoring/SIEM and disaster-recovery service
- [ ] Formal incident-response tabletop/simulation and evidence pack
