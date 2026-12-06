# Fifteen-assessment coverage matrix

Status meanings: **Implemented (simulation)** means source code exists for a local learning workflow; **Partial** means only a starter or subset is present; **Missing** means no substantive implementation/evidence was found in the supplied archive; **Runtime pending** means code exists but requires a local database/browser/environment test.

| # | Assessment area | Current status | Evidence / remaining work |
|---:|---|---|---|
| 1 | Financial customer frontend | Partial; runtime pending | React dashboard includes registration, wallets, transfers, beneficiaries and security forms. Browser accessibility, validation, responsive and end-to-end tests remain. |
| 2 | Financial REST APIs | Partial; runtime pending | Express routes cover customers, auth, wallets, beneficiaries, transfers, payments and dashboard. API contract and negative-case coverage need expansion. |
| 3 | Double-entry ledger database | Implemented in source; runtime pending | SQL schema, debit/credit entries, immutable-entry trigger and deferred balance constraint exist. Must apply migrations and exercise constraints against PostgreSQL. |
| 4 | Financial identity and authorization | Partial; runtime pending | bcrypt, JWT, refresh rotation, MFA/password-reset demos and role middleware exist. Customer CRUD remains unauthenticated; rate limiting and deeper authorization tests are absent. |
| 5 | Python financial calculations | Partial; unit tests pass | Added a Python Decimal calculation module for money rounding, percentage fees and simple interest. A calculation API/service contract and broader edge-case coverage remain. |
| 6 | FastAPI risk analytics | Partial; source tests pass | FastAPI `/health` and `/analyze` rule endpoint exist. Model governance, persistence, versioning and service deployment are not present. |
| 7 | Transfer consistency engine | Implemented in source; runtime pending | Same-currency transfers use DB transactions, row locks, idempotency keys and compensating reversals. Concurrency and failure-injection tests remain. |
| 8 | Payment and notification integrations | Partial simulation only | Payment intents and signed webhook event ingestion exist. No provider adapter, settlement lifecycle, notification delivery or retry queue. |
| 9 | Containerized financial stack | Partial | Docker Compose runs PostgreSQL and Redis. API/web/risk services are not all containerized in this archive. |
| 10 | Git and change governance | Partial | `.gitignore` and GitHub Actions starter exist. Branch protections, PR templates, CODEOWNERS and release/tag evidence are absent. |
| 11 | Secure financial CI/CD | Partial | CI runs API checks and web build. No security scanning, image signing, deployment workflow or environment promotion. |
| 12 | Ledger and payment testing | Partial | Three Python risk tests and a manual API smoke script exist. Automated API/database integration, concurrency and webhook replay suites remain. |
| 13 | Financial API contracts | Partial | OpenAPI reference exists but needs a complete accuracy check against every route and error response. |
| 14 | Secure deployment and recovery | Partial | Local PowerShell backup and separate-database restore-check scripts exist. No deployed HTTPS environment, managed secrets or tested recovery objective. |
| 15 | Financial incident simulation | Partial (tabletop guide only) | Added a tabletop duplicate-webhook/database-outage scenario and evidence template. A facilitated exercise and completed incident report remain. |

## Capstone evidence still required
- Concurrent transfer tests under competing requests.
- Duplicate webhook replay tests and observable idempotent outcomes.
- Failed settlement and reversal scenarios with balanced ledger verification.
- Database migration + backup/restore execution evidence.
- Browser end-to-end test report and API test report.
- Architecture, ER and service-flow diagrams plus a reproducible demo walkthrough.

This is a learning project only. Do not connect it to real payment rails or use real customer/financial data.
