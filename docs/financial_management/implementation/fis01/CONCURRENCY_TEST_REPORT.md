# FIS-01 — Concurrency Test Report

## Result

PASS for the approved kernel concurrency scenarios.

## Concurrent idempotency test

20 simultaneous calls submitted the same legal entity, event type, idempotency key, source and payload.

Observed assertions:

- 1 unique financial event ID.
- 1 unique journal ID.
- 1 outbox row.
- Exactly 1 call reported a newly created effect.
- Remaining calls resolved as duplicates.

The control relies on PostgreSQL uniqueness plus conflict wait/lookup inside the existing transaction primitive.

## Outbox concurrency primitive

Outbox claiming uses `FOR UPDATE SKIP LOCKED`, status `PROCESSING`, attempt count and lease expiry. Duplicate delivery simulation failed a claimed row, reclaimed the same row, incremented attempts to 2, then marked it PUBLISHED. A published row was not reclaimed.

## Transaction rollback

An explicit exception inside `withTransaction` after financial event insert was injected. After rollback, event count was zero.

## Scope limit

No multi-region or external broker concurrency was tested because FIS-01 has no external integration.
