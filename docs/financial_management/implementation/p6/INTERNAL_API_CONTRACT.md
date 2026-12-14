# P6 MVP settlement infrastructure internal contract

## Supported operations

`requestPayout` records a hotel payout request at any time. It stores source references, optional due/cutoff timestamps, metadata and an idempotency key. It does not execute money movement.

`createPayoutTimingRule` stores an immutable timing rule for either `HOTEL_PAYOUT` or `PAYER_COLLECTION`. The current shell contains timezone, local cutoff time, due-day offset, effective window and opaque metadata. The rule does not decide any unresolved accounting or collection policy.

`createScheduledPayoutConfig` stores the fallback schedule for a hotel. `triggerScheduledPayoutFallback` creates at most one payout request for one schedule occurrence. Repeating the same occurrence returns the same request. The scheduler only creates request metadata.

`openReconciliationCase` and `updateReconciliationCase` support manual reconciliation metadata. Statuses are `OPEN`, `IN_REVIEW`, `RESOLVED` and `CANCELLED`. Resolution requires a resolution code. Changes write finance audit events.

## Determinism and idempotency

Due date and cutoff calculation uses an explicit IANA timezone and local clock cutoff. A timestamp before cutoff uses that local day. A timestamp at or after cutoff rolls to the next local day. `dueDays` is then added in local calendar days. No holiday or banking-calendar rule is inferred.

On-demand payout idempotency is scoped by legal entity plus caller key. Scheduled fallback idempotency is scoped by schedule ID plus exact scheduled occurrence. Reusing a key with different immutable request data is rejected.

## Scope boundary

P6 does not implement bank APIs, payout execution, refunds, AR/AP recognition, revenue posting, GL entries, netting, forecasting, custody decisions or prior-period correction policy. OQ-03, OQ-04, OQ-13 and OQ-20 remain unresolved. Timing-rule metadata may carry references to future policy decisions without activating them.
