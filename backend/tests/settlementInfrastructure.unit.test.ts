import { describe, expect, it } from 'vitest';
import { calculateDueDateAndCutoff, SettlementInfrastructureError } from '../services/finance/settlement';

describe('P6 settlement infrastructure cutoff engine', () => {
  it('keeps the same local business day before cutoff', () => {
    const result = calculateDueDateAndCutoff(new Date('2026-12-13T08:00:00Z'), {
      timezone: 'Asia/Bangkok', cutoffLocalTime: '17:00:00', dueDays: 2,
    });
    expect(result.cutoffAt.toISOString()).toBe('2026-12-13T10:00:00.000Z');
    expect(result.dueAt.toISOString()).toBe('2026-12-15T10:00:00.000Z');
  });

  it('moves to the next local business day at or after cutoff', () => {
    const result = calculateDueDateAndCutoff(new Date('2026-12-13T10:00:00Z'), {
      timezone: 'Asia/Bangkok', cutoffLocalTime: '17:00:00', dueDays: 1,
    });
    expect(result.cutoffAt.toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(result.dueAt.toISOString()).toBe('2026-12-15T10:00:00.000Z');
  });

  it('handles daylight-saving offsets deterministically', () => {
    const winter = calculateDueDateAndCutoff(new Date('2026-01-15T12:00:00Z'), {
      timezone: 'America/New_York', cutoffLocalTime: '17:00', dueDays: 0,
    });
    const summer = calculateDueDateAndCutoff(new Date('2026-07-15T12:00:00Z'), {
      timezone: 'America/New_York', cutoffLocalTime: '17:00', dueDays: 0,
    });
    expect(winter.cutoffAt.toISOString()).toBe('2026-01-15T22:00:00.000Z');
    expect(summer.cutoffAt.toISOString()).toBe('2026-07-15T21:00:00.000Z');
  });

  it('rejects invalid rule inputs', () => {
    expect(() => calculateDueDateAndCutoff(new Date('2026-12-13T00:00:00Z'), {
      timezone: 'Asia/Bangkok', cutoffLocalTime: '25:00', dueDays: 0,
    })).toThrow(SettlementInfrastructureError);
    expect(() => calculateDueDateAndCutoff(new Date('2026-12-13T00:00:00Z'), {
      timezone: 'Bad/Timezone', cutoffLocalTime: '17:00', dueDays: 0,
    })).toThrow(SettlementInfrastructureError);
  });
});
