# Financial Risk Register

| Risk | Mô tả | P | Control V2 | Gap |
|---|---|---:|---|---|
| R-01 | Double payout | P0 | reservation, idempotency, bank query | GAP-29,30,42 |
| R-02 | Double refund | P0 | unique refund key, provider query, journal idempotency | GAP-28,55 |
| R-03 | Refund và payout race | P0 | obligation hold + serialized revalidation | GAP-30 |
| R-04 | Subsidy overspend | P0 | atomic budget reserve | GAP-14 |
| R-05 | Double entitlement | P0 | unique consume key | GAP-24 |
| R-06 | Policy hồi tố | P0 | immutable snapshot | GAP-25 |
| R-07 | Beneficiary fraud | P0 | bank account version + maker-checker + payout snapshot | GAP-27,51 |
| R-08 | Payout timeout bị gửi lại | P0 | UNKNOWN state + query before retry | GAP-29,42 |
| R-09 | Advance vượt hạn mức | P0 | risk limit atomic reservation | GAP-33,34 |
| R-10 | Bad debt payer | P0 | aging, stop rules, provisioning/write-off workflow | GAP-19,34 |
| R-11 | Under/over payment | P0 | unmatched cash exception | GAP-22 |
| R-12 | Cash hotel không xác nhận | P1 | direct collection evidence and settlement offset | GAP-10 |
| R-13 | Commission tính sai multi-room | P1 | per-line contract snapshot | GAP-47 |
| R-14 | Cross-period distortion | P1 | approved recognition allocation | GAP-36 |
| R-15 | Closed period mutation | P0 | finance period gate + reopen approval | GAP-17,46 |
| R-16 | Cross-partner data leakage | P0 | API scope + RLS + audit | GAP-39 |
| R-17 | Legal model không phù hợp | P0 | legal gate before production | GAP-02,21 |
| R-18 | Tax/invoice sai | P0 | approved tax matrix | GAP-20,58 |
| R-19 | Operational report bị hiểu là accounting report | P1 | report basis labels/datasets | GAP-54 |
| R-20 | Finance worker fail im lặng | P2 | exception queue, metrics, SLA alerts | GAP-60 |

## Risk acceptance

P0 không được chấp nhận ngầm. Mọi P0 còn open trước production cần owner, mitigation, explicit approval và expiry/review date.

