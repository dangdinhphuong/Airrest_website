# ADR-001 — Guest Identity

**Date:** 2026-12-09 · **Status:** PROPOSED, SECURITY GATE OPEN · **P0:** Q-P0-01

## Context

AIRREST issues application JWTs for accounts and short-lived booking-scoped guests. Supabase Auth is absent from inspected active application code and no RLS policies are declared in repository migrations. A guest inbox needs stable ownership, recovery, conversion, deletion and tenant isolation. Supabase anonymous identities carry the `authenticated` database role and can lose access after logout, browser-data clearing or device switching.

## Decision

**Evaluate Supabase Anonymous Sign-In as preferred future identity provider (G1), conditionally. Do not activate or replace application authentication in this phase.** Preserve application JWT and booking verification (G2) until the complete RLS audit, token mapping and session interoperability are demonstrated. Both candidates require explicit persisted guest-to-booking/ticket binding and a product-approved recovery factor.

## Contract

- Anonymous identity `auth.users.id` is explicitly mapped to independent AIRREST principal and, after verified conversion, to permanent `accounts.id`. Token namespace collisions are prohibited.
- Booking/ticket access must be issued by Express only following a proven ownership challenge, with expiration and revocation. Current role, tenant, entity, account type and `is_anonymous` checks are required on all reads/writes.
- Single-use conversion/linking flow validates possession of both principals. On identity link, refresh session before relying on new `is_anonymous` claim. Preserve read receipts with deduplicated merge and audit trail.
- New device recovery requires independent step-up ownership proof. No silent account link or session reconstruction by booking code alone.
- For private Realtime, use authorized per-principal topics and server-generated safe invalidation events. Never expose guest booking details in topic names or broadcast bodies.
- Rate limiting, CAPTCHA/risk control, abuse budgets, revocation and deletion policies require sign-off.

## Rejected unconditional shortcuts

Enabling anonymous sign-in without reviewing all `authenticated` policies, equating a Supabase Auth UUID with `accounts.id`, and treating anonymous sessions as durable cross-device recovery would leave P0 unsolved.

## Acceptance gate

G1 requires evidence of Supabase Auth configuration and SDK integration, exact JWT bridging, read-only full RLS/grant audit, per-resource access matrix, lifecycle/recovery/merge contract, privacy and abuse controls, proof of current-auth compatibility, threat-model sign-off, and test cases GUEST-01..09. **P0-01 remains OPEN**.

**References:** [guest design](22_GUEST_IDENTITY_DESIGN.md), [discovery](21_SUPABASE_DISCOVERY.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md), https://supabase.com/docs/guides/auth/auth-anonymous, https://supabase.com/docs/guides/auth/auth-anonymous/convert.
