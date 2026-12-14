# Sprint 01 Finance Foundation — Branch Scope A

## Scope implemented

- Generic legal-entity profile and operating-unit primitives layered on the FIS-01 legal-entity key.
- Neutral two-party finance contracts with immutable approved contract versions and half-open effective dating.
- Concurrency-safe overlap prevention for approved contract versions.
- Finance role grants using the Finance V2 permission vocabulary without modifying the global application permission catalog.
- Generic maker/checker dual-control action primitive with distinct-actor enforcement and concurrent decision protection.
- RLS policies for every new foundation table plus explicit server-side legal-entity scoping in the foundation service.

## Design boundaries

The implementation deliberately stores contract `terms` and action `payload` as opaque JSON. It does not select or activate any rule for principal/agent classification, custody of funds, invoice/tax issuer, recognition timing, service scope, payout thresholds, netting, advance policy, refund recourse or other unresolved Open Question.

Contract effective windows use `[effective_from, effective_to)` semantics. Consecutive approved versions can meet exactly at a boundary. Overlap is rejected under a per-contract transaction advisory lock so concurrent approvals cannot both succeed.

## Foundation tables

- `finance_legal_entity_profiles`
- `finance_operating_units`
- `finance_contracts`
- `finance_contract_versions`
- `finance_role_grants`
- `finance_dual_control_actions`

## Acceptance mapping

- P0-TC01 is covered by effective contract-version lookup tests.
- P0-TC02 is covered by concurrent overlapping approval tests.
- P0-TC04 is covered by server-side scope and restricted-role RLS tests.
- Role separation is covered by maker/checker distinct-actor and concurrent decision tests.
- Production-critical unresolved OQs remain open and are not encoded by this foundation slice.

## Verification

- `npm.cmd run typecheck` — PASS.
- `npx.cmd vitest run tests/financeFoundation.unit.test.ts` — PASS, 3/3 tests.
- `RUN_DB_TESTS=1 npx.cmd vitest run tests/financeFoundation.integration.test.ts` — PASS, 6/6 tests.

The first verification attempt through PowerShell's `npm.ps1`/`npx.ps1` wrappers was blocked by the workstation execution policy. Re-running the same commands through the Windows `.cmd` launchers succeeded. No commit, push or deployment was performed.

