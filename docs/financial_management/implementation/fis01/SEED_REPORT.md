# FIS-01 — Seed Report

## Safety boundary

The seed refuses to run unless both conditions are true:

- `NODE_ENV=test`
- `DATABASE_URL` points to localhost, 127.0.0.1 or ::1

No production data, personal information or real bank data is used.

## Synthetic entities and actors

- `LE_SYN_AIRREST_01`
- `LE_SYN_PARTNER_01`
- `ACTOR_FINANCE_MAKER_01`
- `ACTOR_FINANCE_CHECKER_01`

The labels are synthetic and do not establish a legal principal/agent role.

## Seed table counts

The automated seed test asserted the following exact counts after seeding:

| Table | Records |
|---|---:|
| `finance_legal_entities` | 2 |
| `finance_periods` | 3 |
| `finance_events` | 4 |
| `finance_journals` | 3 |
| `finance_journal_lines` | 6 |
| `finance_audit_events` | 4 |
| `finance_outbox` | 3 |

## Relationships and scenarios

- Entity A has one balanced posted journal and one exact reversal.
- Entity B has one balanced posted journal for isolation testing.
- Entity A has one NO-POST metadata event with audit evidence.
- One duplicate/replay submission resolves to the original effect.
- One unbalanced candidate is rejected and rolls back completely.
- Outbox fixtures include PENDING, FAILED/retry and DEAD states.
- One OPEN and one CLOSED period exist for entity A. Entity B has one OPEN period.

## Debit/Credit result

All persisted journal lines balance by currency. The unbalanced candidate is not persisted.

## Idempotency evidence

The seed function was executed twice in the same temporary local DB. Before each seeded state it performs a guarded finance-table cleanup. The second execution produced exactly the same table counts. Duplicate/replay rejection count is 1 and unbalanced rejection count is 1.

## Cleanup

`cleanupFinanceCoreSeed()` truncates only the seven FIS finance tables and is protected by the same test/local DB guard. The automated test executed cleanup and verified zero finance legal entities remained.

## CLI usage

From `backend` on a verified local test DB, run the script with `tsx`. Add `--cleanup` to remove FIS finance seed data. The automated acceptance evidence used the exported seed and cleanup functions inside the embedded PostgreSQL test harness rather than a persistent local database.
