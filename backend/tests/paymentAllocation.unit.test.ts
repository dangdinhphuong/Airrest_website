import { describe, expect, it } from 'vitest';
import { PaymentAllocationError, createCashTransaction } from '../services/finance/allocation';

describe('FIS-02 allocation unit validation', () => {
  it('rejects fractional minor-unit cash amounts before opening a DB transaction', async () => {
    await expect(createCashTransaction({
      legalEntityId: '00000000-0000-4000-8000-000000000001',
      flowDirection: 'INCOMING',
      sourceType: 'SYNTHETIC_TEST',
      sourceRef: 'TX-UNIT-1',
      currency: 'VND',
      amountMinor: 100.5,
      occurredAt: new Date('2026-01-01T00:00:00Z'),
      idempotencyKey: 'unit-fractional',
    })).rejects.toBeInstanceOf(PaymentAllocationError);
  });
});
