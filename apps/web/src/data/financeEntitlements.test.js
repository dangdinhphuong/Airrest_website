import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();
vi.mock('../lib/api', () => ({ api: { get: (...a) => get(...a), post: (...a) => post(...a) } }));

import {
  createSubsidyReservation,
  getEffectiveAirportPolicy,
  getPassengerVerification,
  getSubsidyReservation,
  submitPassengerVerification,
} from './financeEntitlements';

describe('financeEntitlements client', () => {
  beforeEach(() => { get.mockReset(); post.mockReset(); });

  it('builds the effective-policy request and preserves the requested instant', async () => {
    get.mockResolvedValue({ policy: { id: 'p1' } });
    await getEffectiveAirportPolicy({ legalEntityId: 'le1', airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: new Date('2026-06-01T10:00:00Z') });
    const url = get.mock.calls[0][0];
    expect(url).toContain('/api/v1/finance/entitlements/effective-policy?');
    expect(url).toContain('legalEntityId=le1');
    expect(url).toContain('airportCode=HAN');
    expect(url).toContain('at=2026-06-01T10%3A00%3A00.000Z');
  });

  it('maps verification and reservation operations to the P3 API', async () => {
    const verification = { legalEntityId: 'le1', passengerRef: 'SYN-PAX-1' };
    const reservation = { legalEntityId: 'le1', reservationRef: 'SYN-RES-1' };
    await submitPassengerVerification(verification);
    await createSubsidyReservation(reservation);
    await getPassengerVerification('v/1');
    await getSubsidyReservation('r/1');
    expect(post).toHaveBeenNthCalledWith(1, '/api/v1/finance/entitlements/verifications', verification);
    expect(post).toHaveBeenNthCalledWith(2, '/api/v1/finance/entitlements/reservations', reservation);
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/finance/entitlements/verifications/v%2F1');
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/finance/entitlements/reservations/r%2F1');
  });
});
