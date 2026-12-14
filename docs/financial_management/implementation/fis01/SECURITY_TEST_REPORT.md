# FIS-01 — Security Test Report

## Result

FIS-01 security controls: PASS for the synthetic kernel scope.

## RLS test

A non-superuser PostgreSQL role was created only inside the temporary test database. The role received SELECT privileges on finance tables, then the transaction/session context was set to legal entity A.

Observed result:

- Entity A finance event was visible.
- Entity B finance event was not visible.
- The temporary role was revoked and dropped after the test.

This avoids the false confidence that would result from testing only with the PostgreSQL superuser, which bypasses RLS.

## Data controls

- RLS enabled and forced on all FIS-01 finance tables.
- PUBLIC table privileges revoked.
- Financial event and finance audit rows are append-only.
- POSTED journal and line mutations are rejected at DB level.
- All FIS data uses synthetic identifiers.
- No passenger PII, bank account, payment credential or real transaction is used.

## Limitations

Production database role/grant wiring is not configured by FIS-01. No production or Supabase direct-access certification is claimed. This remains a production-go-live control outside the authorized slice.
