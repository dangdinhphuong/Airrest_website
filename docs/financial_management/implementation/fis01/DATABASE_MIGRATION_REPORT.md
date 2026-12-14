# FIS-01 — Database Migration Report

## Migration

`041_financial_core.sql`

The migration was applied repeatedly through the existing migration runner on temporary embedded PostgreSQL databases created by the backend test harness. No production database was used.

## Tables created

| Table | Purpose |
|---|---|
| `finance_legal_entities` | Neutral legal entity dimension for isolation |
| `finance_periods` | OPEN/CLOSING/CLOSED period shell |
| `finance_events` | Immutable financial event identity and idempotency basis |
| `finance_journals` | Journal header and reversal relationship |
| `finance_journal_lines` | Debit/credit double-entry lines in integer minor units |
| `finance_audit_events` | Append-only finance audit trail |
| `finance_outbox` | Transactional integration outbox |

## DB controls

- Unique idempotency key on legal entity + event type + key.
- Composite foreign keys preserve legal entity consistency between event, period, journal and lines.
- Journal posting trigger requires at least two lines and balance per currency.
- Posting only succeeds against an OPEN period.
- POSTED journal headers and lines reject mutation.
- Exact reversal is validated against line number, account, currency, dimensions and swapped debit/credit amount.
- One reversal per original journal.
- Financial events and audit rows reject update/delete.
- CLOSED period direct mutation is blocked in the FIS-01 shell.
- RLS enabled and forced on all finance tables.
- PUBLIC privileges revoked from all finance tables.

## Migration test evidence

The migration was exercised by every DB targeted test after a clean schema reset. FIS-01 DB tests passed 15/15 in the final targeted DB run.

A pre-existing migration regression test has a stale expected migration list. It already omitted migrations 039 and 040 and now also observes 041. This is recorded in `REGRESSION_TEST_REPORT.md` and was not changed to avoid modifying unrelated existing tests.
