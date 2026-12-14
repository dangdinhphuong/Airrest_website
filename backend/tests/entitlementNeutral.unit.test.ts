import { describe, expect, it } from 'vitest';
import {
  assertPolicyWindow,
  assertReservationTransition,
  EntitlementNeutralError,
  normalizeAirportCode,
} from '../services/finance/entitlement';

describe('P3 airport subsidy policy + passenger verification unit contracts', () => {
  it('normalizes airport code and validates policy effective windows', () => {
    expect(normalizeAirportCode('han')).toBe('HAN');
    expect(() => normalizeAirportCode('!')).toThrow(EntitlementNeutralError);
    expect(() => assertPolicyWindow(new Date('2026-01-01T00:00:00Z'), new Date('2027-01-01T00:00:00Z'))).not.toThrow();
    expect(() => assertPolicyWindow(new Date('2027-01-01T00:00:00Z'), new Date('2026-01-01T00:00:00Z'))).toThrow(EntitlementNeutralError);
  });

  it('keeps lifecycle technical and rejects invalid state jumps', () => {
    expect(() => assertReservationTransition('CREATED', 'RESERVED')).not.toThrow();
    expect(() => assertReservationTransition('RESERVED', 'CONSUMED')).not.toThrow();
    expect(() => assertReservationTransition('CREATED', 'CONSUMED')).toThrow(/invalid reservation transition/);
    expect(() => assertReservationTransition('CONSUMED', 'RELEASED')).toThrow(/invalid reservation transition/);
  });
});
