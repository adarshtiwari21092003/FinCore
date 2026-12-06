# FinCore tabletop incident simulation (local educational exercise)

This is a paper exercise for the synthetic FinCore environment. Do not run it against a public service or real customer data.

## Scenario
A demo webhook provider retries the same settlement event several times while the local API intermittently loses its PostgreSQL connection. A dashboard user reports that the transfer view is temporarily unavailable.

## Objectives
- Preserve ledger integrity and avoid processing the same event twice.
- Distinguish an API availability issue from a posted-ledger data issue.
- Record decisions, timestamps, evidence and recovery checks.

## Exercise steps
1. **Detect:** Record the first alert/report, affected local endpoints and the time observed.
2. **Triage:** Check API health, PostgreSQL health and application logs. Do not infer a balance from a partially loaded UI.
3. **Contain:** Stop sending test webhook retries while investigating. Do not delete ledger rows or edit balances manually.
4. **Validate:** Inspect `webhook_events` for the provider event ID and verify whether it was recorded once. For a transfer, verify that its ledger transaction has equal debit and credit totals.
5. **Recover:** Restore database connectivity, then retry only with the same synthetic event ID/idempotency key. Confirm duplicate events are acknowledged without a second business effect.
6. **Close:** Record the root cause, impact, recovery evidence, follow-up owner and prevention work.

## Evidence template
- Exercise date/time:
- Participants/roles:
- Detection source:
- Affected local components:
- Event/idempotency reference (synthetic only):
- Containment decision and time:
- Ledger debit total / credit total:
- Duplicate replay outcome:
- Recovery checks:
- Root cause / contributing factors:
- Follow-up actions and owners:

## Pass criteria
- No manual mutation/deletion of ledger entries.
- Duplicate webhook/event replay does not create a second business effect.
- Every posted ledger transaction remains balanced.
- The incident timeline and recovery evidence are documented.

This document is a tabletop scenario, not proof that a live incident exercise or disaster-recovery drill has been executed.
