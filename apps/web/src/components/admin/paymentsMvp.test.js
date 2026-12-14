import { describe, expect, it } from 'vitest';
import { checkManualPayment, paymentSummary } from './paymentsMvp';

describe('payments MVP helpers', () => {
  it('validates manual collection payload against backend contract', () => {
    expect(checkManualPayment({ bookingId: '11111111-1111-4111-8111-111111111111', amountVnd: '125000', reference: 'BANK-001', note: 'đã kiểm tra' })).toEqual({
      ok: true,
      body: { bookingId: '11111111-1111-4111-8111-111111111111', amountVnd: 125000, reference: 'BANK-001', note: 'đã kiểm tra' },
    });
    expect(checkManualPayment({ bookingId: 'bad', amountVnd: '1', reference: 'abc' }).ok).toBe(false);
    expect(checkManualPayment({ bookingId: '11111111-1111-4111-8111-111111111111', amountVnd: '1.5', reference: 'abc' }).ok).toBe(false);
    expect(checkManualPayment({ bookingId: '11111111-1111-4111-8111-111111111111', amountVnd: '1', reference: 'ab' }).ok).toBe(false);
  });

  it('summarizes loaded payment rows', () => {
    expect(paymentSummary([
      { status: 'SUCCEEDED', amountVnd: 100 },
      { status: 'PENDING', amountVnd: 200 },
      { status: 'FAILED', amountVnd: 300 },
    ])).toEqual({ total: 3, paid: 1, pending: 1, attention: 1, amountVnd: 600 });
  });
});
