# AIRREST Finance MVP operational AR/AP

Implemented migration 047 and isolated backend service/tests for concrete MVP receivable/payable operations.

Coverage includes expected versus confirmed payer/airport receivables and hotel payables, collection status, payable eligibility only after verified funding, idempotent mutations, audit events, legal-entity isolation and row-lock concurrency. Receivable and payable records remain separate, so no automatic AR/AP netting occurs. Hotel direct collection cannot create an AIRREST payable unless `airrest_liability_explicit=true` is deliberately supplied.

No GL account mapping, journal posting, tax, revenue recognition or advanced accounting decision is introduced.

Synthetic seed creates one confirmed payer receivable and one confirmed fully funded hotel payable. Seed execution is restricted to `NODE_ENV=test` and localhost PostgreSQL.
