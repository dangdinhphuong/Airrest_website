import { describe, expect, it } from 'vitest';
import { canonicalJson, FinanceCoreError, postFinancialJournal, sha256 } from '../services/finance/core';

describe('FIS-01 finance core unit behavior', () => {
  it('canonicalizes nested payloads deterministically for idempotency hashing', () => {
    const a = { z: 1, nested: { b: 2, a: 1 } };
    const b = { nested: { a: 1, b: 2 }, z: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(sha256(a)).toBe(sha256(b));
    expect(sha256(a)).not.toBe(sha256({ ...a, z: 2 }));
  });

  it('rejects fractional minor-unit money before opening a database transaction', async () => {
    await expect(
      postFinancialJournal({
        event: {
          legalEntityId: '00000000-0000-4000-8000-000000000001',
          eventType: 'FIS01.UNIT',
          sourceType: 'UNIT',
          sourceId: 'UNIT-001',
          idempotencyKey: 'unit-001',
          payload: {},
          occurredAt: new Date('2026-01-01T00:00:00Z'),
          effectiveAt: new Date('2026-01-01T00:00:00Z'),
        },
        financePeriodId: '00000000-0000-4000-8000-000000000002',
        lines: [
          { accountCode: 'A', currency: 'VND', debitMinor: 1.5 },
          { accountCode: 'B', currency: 'VND', creditMinor: 1.5 },
        ],
        actor: { type: 'UNIT' },
      }),
    ).rejects.toBeInstanceOf(FinanceCoreError);
  });
});

