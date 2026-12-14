import { describe, expect, it } from 'vitest';
import {
  assertDistinctActors,
  assertEffectiveWindow,
  FinanceFoundationError,
  normalizeFinancePermissions,
} from '../services/finance/foundation';

describe('Sprint 01 finance foundation unit primitives', () => {
  it('normalizes the neutral finance permission catalog and rejects unknown permissions', () => {
    expect(normalizeFinancePermissions(['finance:audit:read', 'finance:audit:read', 'finance:reconcile']))
      .toEqual(['finance:audit:read', 'finance:reconcile']);
    expect(() => normalizeFinancePermissions(['finance:principal-agent:choose']))
      .toThrow(FinanceFoundationError);
  });

  it('enforces maker/checker role separation without selecting an approval threshold', () => {
    expect(() => assertDistinctActors('maker-1', 'checker-1')).not.toThrow();
    try {
      assertDistinctActors('actor-1', 'actor-1');
      throw new Error('expected role separation failure');
    } catch (error) {
      expect(error).toMatchObject({ code: 'FOUNDATION_ROLE_SEPARATION' });
    }
  });

  it('uses half-open effective windows with valid chronological bounds', () => {
    expect(() => assertEffectiveWindow(new Date('2026-01-01T00:00:00Z'), new Date('2026-02-01T00:00:00Z'))).not.toThrow();
    expect(() => assertEffectiveWindow(new Date('2026-02-01T00:00:00Z'), new Date('2026-02-01T00:00:00Z'))).toThrow(/after effectiveFrom/);
  });
});

