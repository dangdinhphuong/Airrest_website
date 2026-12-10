# Logical Data Model & ERD

## Supabase-first data boundary and revised logical entities

**All items in this subsection are PROPOSED, not migrations.** The current source contains 50 table definitions across 35 migrations, including hotel `notifications`/`notification_reads`/`notification_settings` and the unrelated `email_outbox`. No repository RLS or pgmq migration was found, and hosted state is unknown. This is an additive logical model with compatibility/migration planning only. [Discovery](21_SUPABASE_DISCOVERY.md).

| Proposed entity / extension | Primary keys and invariants | Purpose and access |
|---|---|---|
| `guest_principals` | `id uuid PK`, optional unique `auth_user_id uuid`, `status` and timestamps | Explicit mapping of future Supabase Auth identity to AIRREST guest principal, server-controlled |
| `guest_booking_access` | (`guest_principal_id`,`booking_id`) unique; `verified_at`, `expires_at`, `revoked_at`, method | Audited binding, must be live-checked against booking ownership |
| `guest_ticket_access` | (`guest_principal_id`,`ticket_id`) unique, same lifecycle | Independent support-ticket authorization after proof |
| `identity_links` | unique source namespace ID + dest `accounts.id`, verification/audit/version | Approved anonymous-to-permanent conversion, never silent merge |
| `notification_events` | unique (`entity_type`, `entity_id`, `transition_revision`, `event_type`) | Domain event written in same SQL transaction as business update |
| `notification_outbox` | unique `event_id`, `status`, `lease_until`, `attempts`, `next_attempt_at`, `last_error_code` | Durable Option A work, bounded retry/DEAD/ack |
| `notifications` / `notification_recipients` | unique (`event_id`, `recipient_principal_id`, `template_version`); read state per recipient | Canonical inbox and authoritative unread count |
| `delivery_attempts` | attempt ID/event ID, outcome/retry timestamp | Restricted audit and incident replay |

Use a namespaced recipient discriminator or separate nullable FKs for **account vs guest principal**, with a check enforcing exactly one canonical recipient and unique partial indexes. Never store booking code as user ID. Treat `auth.users` foreign keys and `realtime.messages` policies as provider-managed integration that requires design review. Avoid exposing `notification_outbox`, `guest_booking_access`, `identity_links` or pgmq to browser roles. Current PostgreSQL app-connection role/RLS bypass and Supabase schemas/grants need live read-only audit before approving client data access.

**Option B:** replacing `notification_outbox` with pgmq requires a business state change and `pgmq.send` within the same `withTransaction(tx)` callback or one atomic SQL function. A separate RPC call is non-atomic. Recipient rows/read state and event idempotency ledger are still persisted. Queue visibility does not guarantee exactly-once recipient processing. [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md).

**Migration safety:** map historical hotel role snapshots conservatively, preserve passenger `notif_seen_at` interpretation, avoid double-read/double-write anomalies, preserve existing account IDs, and version all schema changes after signed P0 design. **No database action executed**.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Current storage
`backend/database/migrations/035_notifications.sql` has hotel-scoped `notifications`, `notification_reads`, `notification_settings`. `passengers/extras.ts` computes passenger feed from `bookings.status_history` and `accounts.notif_seen_at`. `020_email_outbox.sql` is separate.

## PROPOSED logical schema
| Entity | Field | SQL type | Required | Default | Constraint / purpose |
|---|---|---|---|---|---|
| notification_events | id | uuid | Y | generated | PK immutable transition event |
| notification_events | event_key | text | Y | — | UNIQUE entity_type,entity_id,transition_rev,event_key |
| notification_events | entity_type/entity_id | text/uuid | Y | — | Domain canonical reference |
| notification_events | business_id/hotel_id/payer_id/station_id | uuid nullable | N | null | scope immutable at event |
| notification_events | occurred_at | timestamptz | Y | now() | UTC DB |
| notification_events | correlation_id | text | Y | — | trace no token/PII |
| notification_outbox | event_id | uuid | Y | — | FK to events, UNIQUE |
| notification_outbox | status/attempts/next_attempt_at | text/int/timestamptz | Y | PENDING/0/now | PENDING,CLAIMED,FAILED,DONE,DEAD |
| notifications | id/event_id/type | uuid/uuid/text | Y | generated | PK; FK event |
| notifications | title/body/category/priority | text | Y | — | snapshot, no secrets |
| notifications | template_id/version/locale | text/int/text | Y | 1/vi-VN | immutable provenance |
| notifications | entity_type/entity_id/action_ref | text/uuid/text | Y | — | safe registry route |
| notifications | created_at/expires_at | timestamptz | Y/N | now/null | retention/TTL |
| notification_recipients | notification_id/account_id | uuid | Y | — | FK; unique notification_id+account_id |
| notification_recipients | delivery/read_at/availability | text/timestamptz/text | Y/N | PENDING/null/ACTIVE | per-user state |
| notification_recipients | scope_snapshot | jsonb | Y | {} | resource identity not permission forever |
| notification_preferences | account_id/category/channel | uuid/text/text | Y | — | unique account+category+channel |
| notification_preferences | enabled | boolean | Y | true | mandatory override applied at rule |
| notification_delivery_attempts | notification_id/channel/attempt_at/result | uuid/text/timestamptz/text | Y | — | optional if external channels |


## Index/consistency
- `notification_recipients(account_id, availability, read_at, notification_id)` for unread.
- `notifications(created_at DESC,id DESC)` keyset pagination, list recipient join.
- Outbox `(status,next_attempt_at)` partial for due jobs, claim `FOR UPDATE SKIP LOCKED`.
- Unique `event+recipient+template_version` through generated notification recipient identity; safe retried fanout.
- Limit read count to active, authorized rows, filter business/hotel/payer within scope at query time.
- Recipient/user FK delete policy must align account deletion. Soft purge/archive, audit log partition by dates when justified by measured volume.
- **Data retention:** PROPOSED 90d for presentation, longer compliance ledger if approved; PII minimization, no raw token or payment credentials.
- **Migration strategy:** inventory existing hotel notification rows; convert role-based history with approved policy (historical membership at event time not reconstructable). Passenger `notif_seen_at` should be mapped to read flag carefully; history >60d intentionally absent. Use dual-read or read-only fallback until backfill verified. No migration executed.

## ERD — PROPOSED
```mermaid
erDiagram
  ACCOUNT ||--o{ NOTIFICATION_RECIPIENT : receives
  NOTIFICATION_EVENT ||--|| NOTIFICATION_OUTBOX : queues
  NOTIFICATION_EVENT ||--o{ NOTIFICATION : creates
  NOTIFICATION ||--o{ NOTIFICATION_RECIPIENT : delivers
  ACCOUNT ||--o{ NOTIFICATION_PREFERENCE : sets
  NOTIFICATION ||--o{ DELIVERY_ATTEMPT : logs
  NOTIFICATION_EVENT {
    uuid id PK
    text event_key
    text entity_type
    uuid entity_id
    uuid hotel_id
    uuid payer_id
  }
  NOTIFICATION_OUTBOX {
    uuid event_id FK
    text status
    int attempts
  }
  NOTIFICATION {
    uuid id PK
    uuid event_id FK
    text template_id
    text title
    timestamptz created_at
  }
  NOTIFICATION_RECIPIENT {
    uuid notification_id FK
    uuid account_id FK
    text availability
    timestamptz read_at
  }
  NOTIFICATION_PREFERENCE {
    uuid account_id FK
    text category
    boolean enabled
  }
  DELIVERY_ATTEMPT {
    uuid notification_id FK
    text channel
    text result
  }
  ACCOUNT {
    uuid id PK
    text type
  }
```
