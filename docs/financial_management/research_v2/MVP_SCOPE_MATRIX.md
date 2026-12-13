# AIRREST Finance MVP Scope Matrix

## 1. Scope labels

| Label | Meaning |
|---|---|
| MVP CORE | bắt buộc cho MVP tài chính an toàn |
| MVP CONDITIONAL | thiết kế hoặc engine có thể nằm trong MVP, production enablement cần owner hoặc specialist decision |
| ADVANCED | triển khai sau khi MVP controls ổn định hoặc khi business cần |
| PROD GATE | không được xử lý tiền hoặc dữ liệu thật trước khi gate được phê duyệt |

---

## 2. Capability matrix

| Capability | MVP | Advanced | Production decision / gate | Gap linkage |
|---|---|---|---|---|
| Legal entity dimension | MVP CORE | multi-entity optimization | OQ-01, OQ-02 | GAP-01, GAP-02, GAP-21, GAP-37 |
| Contract version and effective dating | MVP CORE | complex contract hierarchy | OQ-10, OQ-16 where relevant | GAP-38, GAP-57, GAP-59 |
| Finance event and idempotency | MVP CORE | high-volume partitioning | none beyond event semantics | GAP-28, GAP-44 |
| Transactional outbox | MVP CORE | cross-region delivery | provider-specific integrations | GAP-44 |
| Double-entry subledger | MVP CORE | external GL automation | OQ-03, OQ-04, OQ-13, OQ-20 | GAP-03, GAP-16, GAP-17, GAP-40, GAP-46 |
| Accounting Event Matrix AE-01..AE-24 | MVP CORE | additional event families | OQ-03, OQ-04 | GAP-16 |
| Financial Invariants | MVP CORE | property-based scale testing | none | multiple P0 controls |
| Customer Funds Held | MVP CORE | multi-currency custody | OQ-02, OQ-03 | GAP-03, GAP-06, GAP-22, GAP-40 |
| Payment Allocation | MVP CORE | automated fuzzy matching | OQ-11, OQ-19 | GAP-06, GAP-08, GAP-22, GAP-28 |
| Unmatched cash queue | MVP CORE | automated resolution scoring | OQ-19 | GAP-08, GAP-22 |
| Treasury liquidity buckets | MVP CORE | portfolio optimization | OQ-02 | GAP-05, GAP-06, GAP-07 |
| AIRREST advance capacity | MVP CONDITIONAL | portfolio credit limits and risk scoring | OQ-09 | GAP-19, GAP-33, GAP-34, GAP-50 |
| Entitlement Reservation | MVP CORE | multi-benefit orchestration | OQ-06 | GAP-14, GAP-24, GAP-25 |
| Subsidy budget reserve and consume | MVP CORE if budgeted payer policy is used | hierarchical budgets | OQ-06 | GAP-14 |
| Passenger source provenance | MVP CORE | multi-source confidence scoring | OQ-18 plus verified provider agreement | GAP-24, GAP-25, GAP-39 |
| Adult, child, infant policy capability | MVP CORE | age-band and document-rule library | owner policy approval | GAP-24, GAP-25, GAP-59 |
| Multi-room and multi-night finance lines | MVP CORE | package and ancillary allocation | OQ-16 for non-room services | GAP-26, GAP-47 |
| Booking finance immutable snapshot | MVP CORE | snapshot compression or archive | OQ-03 | GAP-25, GAP-26, GAP-57 |
| Online payment flow | MVP CORE | multiple PSP routing | OQ-02, OQ-11, OQ-12 | GAP-07, GAP-08, GAP-22, GAP-28 |
| Direct Collection Verification | MVP CORE | POS integration and automated evidence | evidence rule approval | GAP-10, GAP-48, GAP-54 |
| Payer Subsidy Receivable | MVP CORE | credit risk scoring | OQ-03, OQ-13 | GAP-04, GAP-19, GAP-34, GAP-50 |
| Hotel Payable | MVP CORE | advanced offset orchestration | OQ-03, OQ-10 | GAP-04, GAP-05, GAP-12, GAP-13 |
| Two-way partner balance | MVP CORE | automated netting | OQ-10 | GAP-12, GAP-13, GAP-49 |
| AR/AP aging | MVP CORE | predictive collection risk | OQ-14 for dispute timing | GAP-19, GAP-34, GAP-50 |
| Settlement cut-off | MVP CORE | multiple custom calendars | OQ-07, OQ-13 | GAP-17, GAP-36, GAP-48, GAP-53 |
| Due date | MVP CORE | dynamic SLA by risk tier | OQ-07, OQ-14 | GAP-53, GAP-56 |
| Scheduled payout reminder/candidate | MVP CORE | holiday calendar automation | OQ-07 | GAP-41, GAP-53, GAP-60 |
| Request-anytime payout | MVP CORE | partial amount UX | OQ-08 | GAP-41, GAP-53 |
| FUNDED_PAYOUT | MVP CORE recommended | advanced funding optimization | owner confirms production policy | GAP-05, GAP-52 |
| FULL_PAYOUT | MVP CONDITIONAL | ADVANCED recommended | OQ-09, OQ-10, OQ-15 plus Treasury liquidity | GAP-33, GAP-52 |
| PARTIAL_PAYOUT | MVP CONDITIONAL | can move to Advanced if owner declines | OQ-08 plus settlement allocation behavior | GAP-52, GAP-53 |
| Beneficiary snapshot | MVP CORE | verification provider integration | OQ-17 for approval threshold | GAP-27, GAP-51 |
| Maker-checker payout | MVP CORE | risk-based dynamic approval | OQ-17 | GAP-27, GAP-45, GAP-51 |
| Payout PROCESSING, FAILED, UNKNOWN | MVP CORE | multi-bank orchestration | OQ-12 | GAP-07, GAP-29, GAP-42, GAP-43 |
| Query-before-retry | MVP CORE | automated provider failover | OQ-12 | GAP-29, GAP-55 |
| Refund Waterfall | MVP CORE | complex split-tender refund | OQ-11, OQ-12, OQ-15 | GAP-11, GAP-30, GAP-55 |
| Refund and payout concurrency | MVP CORE | distributed lock optimization | OQ-12 | GAP-29, GAP-30, GAP-55 |
| Partner Recovery Receivable | MVP CORE | automated recovery plans | OQ-15 | GAP-12, GAP-32, GAP-33, GAP-49 |
| Customer payment reconciliation | MVP CORE | auto-match tuning | OQ-19 | GAP-08, GAP-22 |
| Payer reconciliation | MVP CORE | EDI or API automation | OQ-14, OQ-19 | GAP-08, GAP-18, GAP-56 |
| Hotel payout bank reconciliation | MVP CORE | bank API automation | OQ-12, OQ-19 | GAP-43 |
| Accounting reconciliation | MVP CORE | automated GL interface | OQ-19, OQ-20 | GAP-03, GAP-16, GAP-17, GAP-54 |
| Finance period close | MVP CORE | multi-entity close orchestration | OQ-20 | GAP-17, GAP-46 |
| Operational versus accounting reports | MVP CORE | BI warehouse and forecasting | OQ-04 | GAP-15, GAP-54 |
| Revenue and commission accounting | MVP CONDITIONAL | advanced revenue schedules | OQ-01, OQ-04 | GAP-15, GAP-47, GAP-54 |
| Invoice and tax automation | ADVANCED | full e-invoice integration | OQ-05 | GAP-20, GAP-58 |
| Advanced netting | ADVANCED | multi-party netting | OQ-10 | GAP-13 |
| Bad debt automation and write-off | ADVANCED after aging baseline | scoring and provisioning | OQ-17, OQ-20 | GAP-19, GAP-34, GAP-50 |
| Migration and opening balances | MVP CORE before production | multi-wave migration | owner migration sign-off | GAP-35 |
| Finance RLS | MVP CORE | policy automation | OQ-18 for sensitive fields | GAP-39 |
| PII encryption and tokenization | PROD GATE | HSM or advanced key lifecycle | OQ-18 | GAP-39 |
| Finance observability and SLA | MVP CORE minimum | advanced SLO and anomaly detection | OQ-14, OQ-19 as applicable | GAP-60 |

---

## 3. MVP payout recommendation

The lowest-risk MVP production configuration is `FUNDED_PAYOUT` because it does not require AIRREST to advance unfunded payer obligations.

This is a roadmap recommendation, not an owner approval. The enabled production policy must still be confirmed by owner and contract.

`FULL_PAYOUT` should remain disabled until advance limits, liquidity controls, recourse rules and approval authority are approved.

`PARTIAL_PAYOUT` may be implemented behind configuration if the team wants a common engine, but it should remain disabled until OQ-08 and statement allocation behavior are approved.

---

## 4. MVP subsidy scope

MVP must support data granularity even if the first payer contract uses a simple award.

| Dimension | MVP requirement |
|---|---|
| Passenger | retain verified entitlement reference per passenger |
| Passenger type | adult, child and infant or equivalent policy classification |
| Booking | immutable subsidy total and policy snapshot |
| Room | finance line per room booking line |
| Room-night | eligible amount and allocated subsidy per stay date |
| Multi-room | sum of line allocation equals booking subsidy used |
| Multi-night | allocation remains reversible by line |
| Cap | subsidy used never exceeds eligible room amount or award snapshot |
| Excess award | unused amount does not become cash and does not auto-transfer to ancillary service |

---

## 5. MVP security scope

MVP security is production-critical and cannot be deferred as a convenience feature.

- auth-derived partner scope
- RLS or equivalent server-side enforcement
- masked passenger identity display
- no raw CCCD in logs
- bank account masking
- beneficiary snapshot
- maker-checker for payout-sensitive actions
- immutable audit reference
- passenger source provenance
- synthetic test data separation
- retention and tokenization policy approved before production data

---

## 6. Explicit Advanced scope

Advanced work includes capabilities that are valuable but do not need to delay a safe funded-only MVP if the relevant contracts allow the reduced scope.

- FULL_PAYOUT portfolio advance engine
- dynamic credit limits and risk scoring
- sophisticated partner netting
- automatic bad debt provision and write-off workflow
- multi-currency and FX accounting
- multi-legal-entity consolidation
- automated e-invoice and tax integration
- multi-bank smart routing
- advanced reconciliation matching
- fraud scoring
- predictive cash forecasting
- anomaly detection and advanced observability

