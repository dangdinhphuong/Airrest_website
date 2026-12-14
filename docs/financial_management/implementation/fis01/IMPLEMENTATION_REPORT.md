# FIS-01 — Implementation Report

## Final implementation status

`PARTIAL PASS — TECHNICAL ACCEPTANCE COMPLETE, FORMAL REVIEW PENDING`

The Financial Core Neutral Kernel is implemented and the technical acceptance evidence is complete for the approved scope. Clean before/after regression evidence now shows zero new FIS-01 regressions. The remaining formal acceptance condition is independent reviewer acceptance by an authorized reviewer.

## Implemented scope

- Financial event persistence with immutable identity and payload hash.
- Idempotency scoped by legal entity, event type and idempotency key.
- Separate double-entry subledger with journal header and lines.
- Debit equals credit validation by currency at the DB posting transition.
- POSTED journal and line immutability.
- Exact linked reversal with one reversal per original journal.
- Append-only finance audit trail.
- Transactional finance outbox with lease, retry, failure, dead and published states.
- Finance period shell with OPEN, CLOSING and CLOSED states.
- Synthetic legal entity isolation with PostgreSQL RLS context.
- Synthetic seed, replay fixture, rejected unbalanced fixture and safe local cleanup.

## Explicitly not implemented

Booking Finance, Subsidy, Direct Collection, AR/AP recognition, Refund, Settlement, Payout, Revenue Posting, real-money provider calls, tax policy, principal/agent policy and any Open Question decision.

## Main implementation files

- `backend/database/migrations/041_financial_core.sql`
- `backend/services/finance/core/index.ts`
- `backend/database/scripts/seedFinanceCore.ts`
- `backend/tests/financeCore.test.ts`
- `backend/tests/financeCore.unit.test.ts`

## Verification summary

- TypeScript typecheck: PASS.
- FIS-01 unit + DB/security/concurrency suite: 17/17 PASS.
- Seed executed twice in embedded local PostgreSQL: reproducible counts PASS.
- `git diff --check`: PASS.
- Baseline non-DB regression: 232 pass, 1 fail, 546 skip.
- Current non-DB regression: 234 pass, 1 fail, 579 skip.
- Baseline DB regression: 743 pass, 27 fail, 9 skip.
- Current DB regression: 778 pass, 27 fail, 9 skip.
- DB failure-set comparison: 27/27 current failures match baseline, 0 new failures attributable to FIS-01.
- No FIS-01 test failed in either targeted run.

## Acceptance decision

Technical FIS-01 kernel behavior is complete for the approved scope. Regression attribution is resolved. Overall acceptance remains PARTIAL PASS solely because acceptance criterion 14 requires an independent audit PASS or non-blocking findings accepted by an authorized reviewer, and that reviewer evidence is not recorded.
