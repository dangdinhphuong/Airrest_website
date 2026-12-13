# Financial Data Dictionary

## Core entities

| Entity | Trường cốt lõi | Ghi chú |
|---|---|---|
| `legal_entities` | id, code, name, country, tax_id_ref, status | pháp nhân chịu tài chính |
| `operating_units` | id, legal_entity_id, type, airport_id/hotel_id, status | mapping sang domain vận hành |
| `finance_contracts` | id, party_a, party_b, type, status | quan hệ thương mại |
| `contract_versions` | id, contract_id, version, valid_from, valid_to, terms_json, approved_by | effective-dated |
| `bank_account_versions` | id, legal_entity_id, account_ref_token, bank_code, holder_name, version, status, verified_at, approved_by | dữ liệu nhạy cảm, không ghi plain secret nếu có token vault |
| `subsidy_policies` | id, contract_version_id, version, criteria_json, award_rule_json, valid_from, valid_to | snapshot rule |
| `subsidy_budgets` | id, policy_id, period, limit_amount, reserved_amount, committed_amount, consumed_amount | management budget ledger |
| `subsidy_entitlements` | id, booking_id, flight_id, policy_id, consume_key, award_amount, used_amount, status, snapshot_json | chống double-use |
| `financial_obligations` | id, booking_id, type, debtor_legal_entity_id, creditor_legal_entity_id, gross_amount, recognized_amount, settled_amount, currency, status, contract_version_id | receivable/payable chính |
| `obligation_holds` | id, obligation_id, type, amount, status, reason_ref | refund/dispute/risk/payout reservation |
| `cash_transactions` | id, owner_legal_entity_id, account_ref, direction, source, amount, currency, external_ref, status, value_at | tiền thực tế |
| `funding_allocations` | id, cash_transaction_id, obligation_id, amount, source_type, status | trace nguồn tiền |
| `finance_journals` | id, period_id, source_event_id, status, posted_at, reversal_of | immutable header |
| `finance_journal_lines` | id, journal_id, account_code, legal_entity_id, partner_id, debit, credit, currency, dimensions_json | double-entry |
| `settlement_runs` | id, partner_id, period_from, period_to, status, basis, version | bảng kê/chốt số |
| `settlement_lines` | id, run_id, obligation_id, amount, commission, adjustment, status | snapshot line |
| `payout_requests` | id, payee_id, policy, requested_amount, eligible_amount, reserved_amount, status, request_key | yêu cầu chi trả |
| `payout_request_lines` | request_id, obligation_id, requested_amount, reserved_amount | allocation |
| `payout_instructions` | id, request_id, beneficiary_snapshot_json, amount, status, external_idempotency_key | lệnh chi trả |
| `payout_attempts` | id, instruction_id, attempt_no, provider_ref, request_hash, response_code, status, created_at | retry audit |
| `reconciliation_batches` | id, source, account_ref, statement_date, status, control_count, control_amount | import batch |
| `reconciliation_items` | id, batch_id, external_line_key, cash_transaction_id, payout_instruction_id, status, difference_amount | match result |
| `dispute_cases` | id, partner_id, obligation_id, disputed_amount, status, reason_code, opened_at, resolved_at | case management |
| `finance_periods` | id, legal_entity_id, period, status, closed_at, reopened_at | accounting control |
| `finance_events` | id, type, source_type, source_id, idempotency_key, occurred_at, payload_hash | event catalog |
| `finance_outbox` | id, event_id, destination, payload, status, attempts | integration outbox |
| `finance_audit_events` | id, actor_id, action, entity_type, entity_id, before_hash, after_hash, request_id, occurred_at | audit evidence |
| `risk_limits` | id, scope_type, scope_id, limit_type, approved_amount, used_amount, valid_from, valid_to | advance/credit control |

## Money fields

Tất cả money dùng `bigint` theo minor unit. VND dùng số nguyên đồng. Nếu mở đa tiền tệ, mỗi record phải có currency và không cộng hai currency nếu chưa qua conversion event được phê duyệt.

## PII

CCCD và dữ liệu hành khách chỉ nên lưu ở mức cần thiết để verify entitlement, có encryption/tokenization, access logging và retention policy. Finance table ưu tiên reference hoặc hashed match key thay vì sao chép PII toàn phần.

