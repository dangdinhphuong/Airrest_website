# P6 seed report

The P6 seed is implemented in `backend/database/scripts/seedSettlementInfrastructure.ts` and is deliberately restricted to `NODE_ENV=test` with a local PostgreSQL target.

It creates one synthetic legal entity, one hotel payout timing rule, one daily scheduled fallback configuration, one on-demand payout request, one scheduled-fallback payout request and one manual reconciliation case moved to `IN_REVIEW`. Finance audit events are produced through the same service functions used by tests.

The fixtures contain no real bank account, payment execution, refund, accounting recognition, GL, netting or forecasting data. The timing-rule fixture explicitly marks policy status as unresolved.

Expected row counts after a clean seed are 1 timing rule, 1 schedule configuration, 2 payout requests, 1 reconciliation case and 4 audit events.
