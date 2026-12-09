# Open Questions & Decision Register

## Supabase-first revision of P0 decision register

**Q-P0-01 remains OPEN.** [ADR-001](23_ADR-001_GUEST_IDENTITY.md) selects conditional Supabase Anonymous Sign-In research with current application JWT compatibility preserved. Must verify deployed Supabase Auth/SDK, every existing live RLS policy/grant, anonymous `authenticated` role exposure, booking/ticket binding, multi-device recovery factors, token expiry/revocation, new/existing account linking, token refresh after `is_anonymous` conversion, CAPTCHA/abuse, private topic authorization and acceptance tests. [Guest design](22_GUEST_IDENTITY_DESIGN.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md).

**Q-P0-02 remains OPEN.** [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md) recommends current PostgreSQL **Option A transactional outbox + existing backend worker**. Compare with pgmq Option B after extension/plan verification; document atomic transaction boundaries for each business state transition and verify rollback, retries, DLQ, duplicates, concurrency, ordering and recovery. [ADR-004](26_ADR-004_BACKGROUND.md).

**Other unverified Supabase facts** — deployed Cloud/self-hosted provider, SDK/keys, schema/policies/functions/triggers/installed extensions, Realtime publication/channel configuration, Edge Functions, Queues, Cron, plan quotas and cost must be recorded in the [discovery register](21_SUPABASE_DISCOVERY.md) before release. This refines the existing 20 questions without silently marking any resolved. No business owner/security approver has signed a decision.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

| ID | Severity | Question / decision required | Owner proposed | Impact if open |
|---|---|---|---|---|
| Q-P0-01 | P0 | Guest notification identity? Booking JWT TTL, ticket lookup, visitor cross-device consent, anonymous account binding. | Product + Security | Cannot guarantee A00 delivery/privacy |
| Q-P0-02 | P0 | Atomic transactional event outbox and fatal failure handling? Ownership, workers, retries/dead-letter. | Tech lead | Critical missed notifications after commit/restart |
| Q-P1-03 | P1 | Historical role-scoped hotel notifications migrate to whom? Unknown past membership. | Product + Data | Potential old alert disclosure |
| Q-P1-04 | P1 | Passenger notif_seen_at mapping and cutover behavior preserving unread? | Product + Data | Mark all regression |
| Q-P1-05 | P1 | Which alerts mandatory/disableable, especially refund, auth lock, critical delay? | Ops + Legal | Over-/under-notification |
| Q-P1-06 | P1 | Support ticket assignment, support guest identity, queue broadcast fallback? | Support owner | Recipient uncertain |
| Q-P1-07 | P1 | Exact admin OPS FINANCE/SUPPORT operational assignment to task? | Ops owner | Broad admin leaks or missing tasks |
| Q-P1-08 | P1 | Reminders SLA, timezone, business-hours, retry count, escalation threshold and stop condition? | Ops + Product | Escalation cannot be safely scheduled |
| Q-P1-09 | P1 | Deletion and privacy retention (90d draft), data export/forget semantics? | Security + Legal | Privacy/compliance uncertainty |
| Q-P1-10 | P1 | Approved deep links per portal and user flows, especially guest and PWA offline? | Frontend owner | Cannot verify click action |
| Q-P1-11 | P1 | Locale requirements: vi-VN only or en-US? | Product | Template acceptance unclear |
| Q-P1-12 | P1 | Should read-unread be reversible, archive allowed, action required status separate? | Product | UI and schema decisions |
| Q-P1-13 | P1 | One hotel owner and business owner same account: grouping/duplicate UI? | Product | Duplicate alerts |
| Q-P1-14 | P1 | How handle staff changing hotel mid-shift, role revoked, new assignee? Should legacy role notification_settings override enable delivery even without underlying business permission, while action/detail still require current authorization? | Security + Hotel operations | Access leak, missed task, or behavior change for custom roles |
| Q-P1-15 | P1 | Max frequency and priority for flight alerts and retries? | Ops + Payer | Alert fatigue |
| Q-P2-16 | P2 | Email/PWA push consent, opt-in UX and whether SMS is in-scope? | Product | Extra cost and infrastructure |
| Q-P2-17 | P2 | Expected 1-year users, events/min, storage budget, concurrent socket count? | Infrastructure | Targets are only assumptions |
| Q-P2-18 | P2 | Operational monitoring destination and on-call for DEAD notifications? | Ops | Failure may remain unseen |
| Q-P2-19 | P2 | Which actual transition edges in booking, support, delay, payout are permitted by state guards? | Backend owner | State catalog uses enum abstraction |
| Q-P2-20 | P2 | Cloudflare tunnel/websocket/prod environment status and Compose profile during release? | DevOps | Deployment assumptions unverified |


## Decision criteria
For each P0/P1, record decision, rationale, accountable owner, date, impact on events/rules/templates/tests, then update SRS and RTM. No default SLA/guest entitlement can be inferred from example text.
