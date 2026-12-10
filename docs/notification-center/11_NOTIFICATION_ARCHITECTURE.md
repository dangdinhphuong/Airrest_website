# Architecture Decision & Reliability

## Supabase-first architecture update — supersedes unconditional transport preference

**PROPOSED** — database source of truth remains the **existing PostgreSQL endpoint** using the app's `pg` transaction layer. REST / Express retains domain authorization and application-owned JWT. Notification-required state transitions persist `notification_events` and `notification_outbox` on the **same transaction client**. A bounded consumer integrated with the existing API backend persists exact recipient rows and read state. Only after durability may it send an invalidation over existing Socket.IO. This consumes existing deployment resources and requires no extra queue service. See [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md) and [ADR-004](26_ADR-004_BACKGROUND.md).

**CONDITIONAL Supabase options** — Option B `pgmq` queue is a future substitute for the outbox table only after same-transaction enqueue and extension/grants are verified. Supabase private **Broadcast** is the preferred candidate for multi-node invalidation after JWT/RLS interoperability proof, but current Socket.IO remains the compatible near-term transport. Supabase Anonymous Sign-In is blocked until all live RLS and account-identity mapping are checked. Postgres Changes is evaluated but requires carefully scoped publication and row authorization. [ADR-001](23_ADR-001_GUEST_IDENTITY.md) · [ADR-003](25_ADR-003_REALTIME.md) · [ADR-005](27_ADR-005_RLS_ISOLATION.md).

```mermaid
flowchart LR
  Client["AIRREST Web/PWA"] -->|application JWT| API["Existing Express API"]
  API -->|one atomic tx: state + event| PG[("Existing PostgreSQL / hosting unconfirmed")]
  PG --> Outbox[("Durable Notification Outbox — proposed")]
  Worker["Existing backend consumer — proposed"] -->|claim + retry| Outbox
  Worker -->|idempotent fanout| Inbox[("Scoped Notification Recipients")]
  Inbox -->|REST list/read/count/sync| API
  Worker -.->|invalidation after persist| Socket["Socket.IO existing"]
  Worker -.->|conditional JWT + RLS gate| Broadcast["Supabase private Broadcast"]
  Socket -.-> Client
  Broadcast -.-> Client
```

**Recovery:** failed socket/broadcast delivery must never remove inbox entries. Signed cursor REST sync after reconnect/refocus reconciles gaps and unread counts. Re-evaluate rights on each REST access and account/guest revocation; never use a prior `role_ids` snapshot as perpetual permission. Database/RLS/provider settings were not changed by this research.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Technical decision matrix
| Tiêu chí | Polling | SSE | Socket.IO existing | Web Push |
|---|---|---|---|---|
| Latency | Theo interval | Thấp | Thấp | Phụ thuộc OS/browser |
| CPU / RAM | HTTP overhead mỗi poll | Server stream | Socket per user | Subscription + provider |
| Network | Trung bình/cao | Nhẹ | Nhẹ | Push service phụ thuộc browser |
| Complexity | Thấp | Vừa | Đã có infrastructure | Cao |
| Reconnection | Manual poll | Auto retry | Client reconnect | Browser/OS quản lý |
| Authentication | HTTP token | HTTP token | Handshake JWT và server-room | Subscription ownership |
| Cloudflare tunnel | HTTP bình thường | Cần test buffering | Cần test websocket upgrade | Web push qua browser gateway |
| Docker / Windows | Tương thích | Tương thích | Đã dùng hiện tại | Tương thích tùy browser |
| Mobile/PWA | Tốt khi online | Tốt khi online | Tốt khi online | Tốt khi permission & browser hỗ trợ |
| Cost | Miễn phí | Miễn phí | Miễn phí với stack hiện có | Chi phí quản lý/consent |
| Scale | Tăng RPS | Kết nối lâu | Kết nối lâu | Ngoài bối cảnh MVP |


**PROPOSED:** REST persisted source of truth + Socket.IO invalidate events. Nếu Socket disconnect thì HTTP fetch theo cursor, khi browser tab active/refocus và on-connect. Có thể poll giảm tần suất khi socket down; không mở new Kafka/Redis mặc định.

## Notification Sequence — PROPOSED
```mermaid
sequenceDiagram
  participant U as Actor
  participant API as Domain API
  participant DB as PostgreSQL
  participant W as Outbox Worker
  participant S as Socket.IO
  participant FE as Web/PWA
  U->>API: Change business state
  API->>DB: BEGIN; validate & update; insert event_outbox
  DB-->>API: COMMIT
  API-->>U: 2xx result
  W->>DB: Claim event with SKIP LOCKED
  W->>DB: Resolve recipient and persist notification (idempotent)
  W->>S: notify:changed (IDs only)
  S-->>FE: invalidate cache
  FE->>API: GET /notifications?cursor=...
  API->>DB: Scoped query + current permissions
  DB-->>API: recipient rows
  API-->>FE: items + unread
```

## Vòng đời & reliability

### Notification Lifecycle State Diagram — PROPOSED
Ba trục trạng thái dưới đây độc lập. `DELIVERED` chỉ có nghĩa notification đã được ghi bền vững và có thể đọc từ inbox cho recipient hợp lệ. Socket signal, email và Web Push có trạng thái giao riêng, không được dùng để khẳng định người dùng đã nhận hoặc nhìn thấy. `READ` không có nghĩa công việc đã được xử lý.

```mermaid
stateDiagram-v2
  direction LR
  state Delivery {
    [*] --> D_PENDING
    D_PENDING --> D_DELIVERED: persisted + recipient bound
    D_PENDING --> D_FAILED: transient failure
    D_FAILED --> D_RETRYING: scheduled retry
    D_RETRYING --> D_DELIVERED: persisted successfully
    D_RETRYING --> D_FAILED: retry failure
  }
  state Reading {
    [*] --> R_UNREAD
    R_UNREAD --> R_READ: explicit mark read
  }
  state Availability {
    [*] --> A_ACTIVE
    A_ACTIVE --> A_ARCHIVED: permitted archive
    A_ACTIVE --> A_EXPIRED: expiry or obsolete action
    A_ACTIVE --> A_REVOKED: lost authorization
    A_ARCHIVED --> A_EXPIRED: retention sweep
    A_ARCHIVED --> A_REVOKED: lost authorization
    A_EXPIRED --> A_REVOKED: lost authorization
  }
```

| Dimension | From → To | Trigger / guard | Persisted effect | Acceptance |
|---|---|---|---|---|
| Delivery | PENDING → DELIVERED | Worker persisted recipient row after commit; idempotency key valid | `delivered_at` and event correlation | N-TC-REL-02 |
| Delivery | PENDING/RETRYING → FAILED | DB/transient processing error | attempts + error code, bounded retry queue | N-TC-REL-02 |
| Delivery | FAILED → RETRYING → DELIVERED | Retry due; worker lease acquired | Retry same event/recipient; unique prevents duplicate | N-TC-REL-02 |
| Read | UNREAD → READ | Authorized user explicitly marks one/all; item available | `read_at` immutable/idempotent | N-TC-LIF-01 |
| Availability | ACTIVE → ARCHIVED | User archive only after product policy approval Q-P1-12 | Remove from default inbox; retain audit | N-TC-LIF-01 |
| Availability | ACTIVE/ARCHIVED → EXPIRED | TTL or business action no longer relevant | Disable action link; retain permitted history | N-TC-LIF-02 |
| Availability | ACTIVE/ARCHIVED/EXPIRED → REVOKED | Current authZ revoked, reassignment, ownership change | Hide sensitive content and reject detail/action | N-TC-LIF-02 |

**Policy decisions:** `READ → UNREAD` không mở trong MVP đề xuất và vẫn là câu hỏi Q-P1-12. Archive do người dùng là optional, chỉ kích hoạt khi được phê duyệt. Business `action_required`/`action_resolved` được xác định từ entity ở thời điểm truy vấn và độc lập với `read_at`. Khi entity terminal, các reminder pending cần được hủy. Sau khi hết quyền, luôn từ chối GET detail và deep link, kể cả notification đã đọc. `FAILED` quá số lần thử phải vào hàng xử lý lỗi vận hành với audit, không được coi là delivered.

- **Commit atomicity:** thêm notification outbox vào cùng PostgreSQL transaction với state change. Chỉ ACK event sau commit; worker lease + retry. WebSocket là tín hiệu, không là durable delivery.
- **Idempotency:** unique `event_id,recipient_id,template_version`; dedupe retry và multi-worker.
- **Out-of-order:** cursor theo `created_at, id` và entity revision; không tái mở notification khi transition mới terminal.
- **Server restart:** worker resume pending, REST vẫn trả persisted rows. Khi lost socket, tab reconnect → list/unread reconciliation.
- **Logout/token expiration:** clear local cache, close socket, API 401. Authorization lại sau đổi account/hotel/role; revoke failed access.
- **Multi-tab/device:** DB read state là một bản, client on-focus/on-socket sync.
- **Operational failure:** dead-letter recording, metric failures and lag. Email worker hiện tại làm mẫu kiến trúc, không sử dụng email tự động cho mọi event.

## Deployment Architecture — PROPOSED
```mermaid
flowchart TB
  Internet["Browser/PWA"] --> CF["Cloudflare Tunnel — optional profile"]
  CF --> Web["web-prod / reverse proxy"]
  Web --> API["api — Express + Socket.IO"]
  API --> PG[("PostgreSQL")]
  API --> OUT["In-process outbox worker (single instance MVP)"]
  OUT --> PG
  OUT --> API
  API --> OL["Ollama AI local (existing)"]
  API --> EM["Email outbox existing"]
```
Current Docker config includes cloudflared, api, web-prod, ollama. Live status **UNKNOWN**. Deploy worker counts/leader guard require validation before scaling >1 instance.
