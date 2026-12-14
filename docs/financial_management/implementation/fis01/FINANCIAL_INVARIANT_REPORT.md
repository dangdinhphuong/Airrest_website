# FIS-01 — Financial Invariant Report

## Invariants in the approved FIS-01 scope

| Invariant | Result | Evidence |
|---|---|---|
| 1. Posted journal balances debit and credit by currency | PASS | DB trigger plus balanced/unbalanced tests |
| 12. Posted journal cannot update/delete | PASS | Header and line mutation tests |
| 13. Reversal references original and exactly reverses line amount/account | PASS | DB exact-reversal trigger and reversal test |

## Supplemental controls exercised by FIS-01

| Control | Result | Scope note |
|---|---|---|
| Invariant 20 legal entity isolation primitive | PASS | Synthetic restricted-role RLS test only. Production role certification is later |
| Invariant 11 closed period direct mutation | SHELL PASS | FIS-01 blocks posting to CLOSED and direct CLOSED period update. Full correction/reopen policy remains OQ-20 |
| Invariant 6 uniqueness | KERNEL PASS ONLY | Event idempotency uniqueness is tested. Business recognition uniqueness is not activated |

## Debit/Credit evidence

Synthetic seed creates 3 posted journals with 6 lines. Aggregate VND debit equals aggregate VND credit. The rejected unbalanced fixture leaves no event, journal or outbox residue.

## Business invariant leakage

No subsidy, payout, revenue, Direct Collection, AR/AP or tax posting is activated by FIS-01.
