# Financial Security Model

## Permission model đề xuất

| Permission | AIRREST Finance Maker | Checker | Treasury | Accountant | Auditor | Hotel Finance | Payer Finance |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| finance:obligation:read | ✓ | ✓ | ✓ | ✓ | ✓ | own | own |
| finance:subsidy:manage | ✓ | ✓ approve |  |  | read |  | own policy role |
| finance:bank-account:manage | ✓ | ✓ approve | read | read | read | propose own | propose own |
| finance:payout:request |  |  |  |  |  | own |  |
| finance:payout:approve |  | ✓ |  |  |  |  |  |
| finance:payout:execute |  |  | ✓ |  |  |  |  |
| finance:reconcile | ✓ | ✓ approve | ✓ | ✓ | read |  |  |
| finance:period:close |  | ✓ |  | ✓ maker | read |  |  |
| finance:audit:read | scoped | scoped | scoped | ✓ | ✓ | own | own |

## RLS scope

Nếu Supabase direct REST/DB path được mở, financial tables cần RLS. Partner user chỉ đọc row có legal entity/unit được mapping từ authenticated account. Client không được truyền `hotel_id`/`payer_id` để tự mở scope.

Admin service role bypass RLS chỉ dùng server-side và mọi action nhạy cảm vẫn qua permission + audit.

## Maker-checker

Các action sau cần tách maker/checker hoặc risk-based dual control.

- thay đổi bank account thụ hưởng
- approve payout trên threshold
- manual reconciliation làm thay đổi cash truth
- write-off/bad debt
- reopen closed period
- high-value adjustment
- advance limit change

Maker và checker không được cùng `account_id` cho cùng decision.

## Secret và PII

- Không log bank account full number, CCCD full value, API key, webhook secret.
- Bank/identity sensitive values dùng encryption/tokenization và masked display.
- Audit log lưu reference/hash thay vì secret.
- PII retention phải theo approved data policy.

## Threat controls

| Threat | Control |
|---|---|
| IDOR partner | auth-derived scope + RLS |
| payout account takeover | MFA/step-up nếu có, maker-checker, cooldown/risk alert |
| replay webhook | signature + event idempotency + timestamp rule |
| duplicate command | Idempotency-Key + unique DB constraint |
| race | transaction locks/version checks |
| audit tampering | append-only events, restricted write, external log retention option |

