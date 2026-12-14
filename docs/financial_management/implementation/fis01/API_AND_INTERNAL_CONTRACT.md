# FIS-01 — API and Internal Contract

## Public API

FIS-01 adds no public HTTP endpoint and no business UI integration.

## Internal service boundary

Module: `backend/services/finance/core/index.ts`

| Contract | Behavior |
|---|---|
| `setFinanceLegalEntityContext` | Sets transaction-local RLS context |
| `recordFinancialEvent` | Creates immutable event or returns an idempotent existing event. Different payload/source with the same key is rejected |
| `postFinancialJournal` | Atomically records event, DRAFT journal, lines, POSTED transition, audit and outbox |
| `reversePostedJournal` | Creates a new exact reversal journal linked to the original |
| `writeFinanceAudit` | Appends legal-entity scoped audit evidence |
| `enqueueFinanceOutbox` | Writes an outbox row inside the caller transaction |
| `claimFinancialOutbox` | Claims due rows using lease semantics and `FOR UPDATE SKIP LOCKED` |
| `markFinancialOutboxPublished` | Moves PROCESSING to PUBLISHED |
| `markFinancialOutboxFailed` | Moves PROCESSING to FAILED or DEAD with retry metadata |
| `getFinancialTrace` | Resolves event to journal and outbox rows inside one legal entity scope |

## Money contract

Amounts use integer minor units in TypeScript and PostgreSQL `bigint`. Service validation requires `Number.isSafeInteger` and rejects negative or fractional monetary values.

## Idempotency contract

Identity is `(legal_entity_id, event_type, idempotency_key)`. A replay with the same source and payload returns the persisted effect. The same key with a different payload or source raises `IDEMPOTENCY_CONFLICT`.

## Transaction contract

All financial writes use the existing `withTransaction` primitive. Journal, audit and outbox persistence occur in the same PostgreSQL transaction. An unbalanced journal causes rollback of event, journal and outbox.

## Period contract

FIS-01 posts only into OPEN periods. CLOSING and CLOSED cannot receive new journal postings. Reopen/materiality/correction policy from OQ-20 is not implemented.
