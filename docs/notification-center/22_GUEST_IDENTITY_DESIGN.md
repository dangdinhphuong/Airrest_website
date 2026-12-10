# Guest Identity and Notification Ownership — SUPABASE-FIRST DESIGN

**Status: PROPOSED / P0-01 OPEN.** Derived from [repository discovery](21_SUPABASE_DISCOVERY.md) and [ADR-001](23_ADR-001_GUEST_IDENTITY.md). No guest identity migration or session change has been performed.

## Present boundary

The active booking lookup validates booking code and phone at the API and can issue a short-lived application JWT with `kind=GUEST` and `bookingCode`. The Socket.IO server assigns the `booking:{code}` room. This proves limited session access to a booking at issuance, but does not define a durable person identity, cross-device restore, support-ticket-only ownership, account merging or inbox history. Do not use booking code alone as proof.

## Candidate designs

| Axis | G1 — Supabase Anonymous Sign-In | G2 — Existing booking JWT + durable guest binding |
|---|---|---|
| Identity | `auth.users.id` UUID with `is_anonymous=true` | Independent server-created guest principal ID and booking ownership rows |
| Session lifecycle | Supabase access/refresh tokens; client storage; logout/clear storage loses access | Existing short JWT + revalidated booking lookup or server-issued recovery grant |
| Auth compatibility | Requires SDK, trusted Supabase token validation, explicit mapping to existing custom JWT domain and RLS audit | Fits current Express auth, but durable guest schema & session renewal must be designed |
| Booking binding | Server verifies code+phone and creates a narrowly scoped binding to internal booking UUID | Same step-up check binds principal to booking UUID |
| Account conversion | Link email/phone/OAuth identity, refresh session, then explicitly map to application account | Explicit authenticated claim + owner verification + controlled merge |
| Cross-device | Anonymous session by itself does **not** recover on second device | Re-prove booking ownership through a step-up recovery procedure |
| Read isolation | RLS plus server-side entity authorization | Server-side entity authorization, with future RLS if REST exposed |
| Operational impact | Introduces new auth surface, requires tests on existing RLS and JWT/RBAC | Fewer dependencies, guest recovery still a product/security decision |

**Recommendation under evidence gap:** investigate G1 first, but retain existing authentication until JWT interoperability, active RLS/grants and account mapping have been verified. An anonymous session alone does not close the multi-device requirement. G2 is the compatibility fallback. Product/security must approve an ownership-recovery method.

## Proposed identity and binding contract

1. **Canonical identity:** notification recipient is a server-issued stable `guest_principal_id` (UUID). If G1 is later adopted, keep explicit `guest_principals.auth_user_id` nullable unique mapping to Supabase `auth.users.id`. Existing permanent users remain linked by `accounts.id`; never compare IDs from two namespaces directly.
2. **Ownership:** a binding `guest_booking_access(guest_principal_id, booking_id, validated_at, verification_method, expires_at, revoked_at)` is created only after proof accepted by the booking service. A future `guest_ticket_access` uses ticket UUID and independently verified relationship. One principal may have multiple expressly verified bookings, and one booking may have multiple separately authorized viewers according to policy. Booking code is a lookup key, not recipient identity.
3. **Access checks:** at issue, list, detail, read, count, sync, action and reconnect, validate session, exact principal-to-booking/ticket association, live ownership, revocation and entity scope. Use generic 404 for cross-tenant ID probes. No token or phone number in notification payload.
4. **Initial identity:** on a successful code+phone lookup, attach or create identity following a rate-limited transaction. Do not silently bind every visitor with the booking code. For guest notification enrollment, require explicit product-approved consent where appropriate.
5. **Guest-to-permanent:** verified proof of both identities, atomic migration or shared-grant assignment with collision controls; existing account linking is a separate, privileged operation with proof of control of the destination account. Refresh tokens/claims after conversion. Preserve event/read history, prevent stale session access, audit IDs. Never auto-merge by matching email or phone alone.
6. **Recovery:** a new device or cleared browser storage requires a fresh booking ownership challenge with throttling and step-up verification. The complete choice of factors, expiry, consent and cancellation is **OPEN Q-P0-01**. A Supabase anonymous JWT cannot by itself restore a lost anonymous session.
7. **Credential lifecycle:** bound session expiry, short access-token TTL, refresh rotation or reissue with proof, central revocation marker and session invalidation design. Current application guest token defaults to 2h and does not implement a durable revoke list. Revocation must affect REST immediately and channel access within documented reconnection/refresh bounds.
8. **RLS:** anonymous and permanent Supabase Auth users both have database role `authenticated`. Design policies using `auth.uid()` only after matching validated Auth principal and using `(auth.jwt()->>'is_anonymous')::boolean` for distinctions. Do not enable anonymous login until [ADR-005](27_ADR-005_RLS_ISOLATION.md) gate passes.
9. **Realtime:** a private channel must bind to an authorized principal and current booking or ticket. `realtime.messages` authorization is distinct from application-table RLS; channel join must reject guessed topics. On session refresh, set token/rejoin as required. An already joined channel needs an explicit revocation/reconnect strategy; only safe invalidation IDs allowed.
10. **Abuse defense:** rate-limit challenge issuance and verification per IP/device/booking, CAPTCHA/risk-based challenge where needed, cooldowns, lockouts, generic errors, optional proof-of-work as approved, storage/MAU safeguards and safe telemetry (no raw OTP/token).

## State machine

`UNVERIFIED -> VERIFIED_TEMPORARY -> BOUND_ACTIVE -> EXPIRED/REVOKED`. A recovered visitor returns through `UNVERIFIED` before issuance of a new binding. Conversion from `BOUND_ACTIVE` creates a separately verified permanent identity and records a link. Once `REVOKED`, all readers and tabs must lose access to sensitive content. Historical alerts remain DB-backed subject to retention and consent.

## Acceptance and test strategy

- GUEST-01 anonymous enrollment does not allow access to any other booking, payer, hotel, support ticket or account.
- GUEST-02 guessing booking codes/notification IDs/channel topics yields denied access and no PII.
- GUEST-03 token expiry, browser wipe, logout and new device enforce re-proof; prescribed recovery restores only authorized historical notifications.
- GUEST-04 conversion preserves unread/read state, refreshes `is_anonymous` token claim and prevents duplicate/unauthorized identity merges.
- GUEST-05 linking an existing account requires independent proof, consent and atomic binding with rollback on failure.
- GUEST-06 revoke, reassignment, booking cancellation and account lock deny REST access and prevent future sensitive broadcasts.
- GUEST-07 `authenticated`-role anonymous user cannot call policies/RPCs intended for permanent users, including non-notification tables.
- GUEST-08 parallel enrollment, replayed challenges and duplicate retries cannot produce contradictory ownership.
- GUEST-09 anonymous sign-in abuse throttling, CAPTCHA verification and cost ceilings are measured.

See [16_TEST_CASES.md](16_TEST_CASES.md) for executable-case definitions and [17 RTM](17_REQUIREMENT_TRACEABILITY_MATRIX.md). **None executed.**
