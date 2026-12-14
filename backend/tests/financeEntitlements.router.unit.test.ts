import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../lib/errors';
import { signAccountToken } from '../lib/jwt';
import type { AuthContext } from '../lib/jwt';

const svc = vi.hoisted(() => ({
  findEffectiveAirportSubsidyPolicy: vi.fn(),
  recordPassengerVerification: vi.fn(),
  createAirportSubsidyReservation: vi.fn(),
}));

vi.mock('../services/authz', () => ({
  resolveAuth: vi.fn(async (claims: AuthContext) => ({
    ...claims,
    accountType: 'ADMIN',
    permissions: claims.sub === 'reader'
      ? ['admin:payer:read']
      : claims.sub === 'manager'
        ? ['admin:payer:read', 'admin:payer:manage']
        : [],
  })),
}));

vi.mock('../services/finance/entitlement', async (importOriginal) => {
  const original = await importOriginal<typeof import('../services/finance/entitlement')>();
  return {
    ...original,
    findEffectiveAirportSubsidyPolicy: svc.findEffectiveAirportSubsidyPolicy,
    recordPassengerVerification: svc.recordPassengerVerification,
    createAirportSubsidyReservation: svc.createAirportSubsidyReservation,
  };
});

import { financeEntitlementsRouter } from '../api/modules/financeEntitlements/financeEntitlements.router';
import { errorHandler } from '../api/middleware/errorHandler';
import { EntitlementNeutralError } from '../services/finance/entitlement';

const app = express().use(express.json()).use('/api/v1/finance/entitlements', financeEntitlementsRouter).use(errorHandler);
const token = (sub: 'reader' | 'manager' | 'none') => signAccountToken({ sub, accountType: 'ADMIN' });
const bearer = (sub: 'reader' | 'manager' | 'none') => ({ Authorization: `Bearer ${token(sub)}` });
const legalEntityId = '00000000-0000-4000-8000-000000000101';
const policyVersionId = '00000000-0000-4000-8000-000000000201';

describe('P3 Finance Entitlements router contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('serves effective-policy without authentication while keeping writes protected', async () => {
    svc.findEffectiveAirportSubsidyPolicy.mockResolvedValue({ id: policyVersionId, versionNo: 1, verificationRules: {}, provenance: {} });
    const publicRequest = await request(app).get('/api/v1/finance/entitlements/effective-policy')
      .query({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: '2026-06-01T00:00:00Z' });
    expect(publicRequest.status).toBe(200);

    const deniedWrite = await request(app).post('/api/v1/finance/entitlements/verifications').send({});
    expect(deniedWrite.status).toBe(401);
  });

  it('delegates effective-policy resolution to the entitlement service', async () => {
    svc.findEffectiveAirportSubsidyPolicy.mockResolvedValue({ id: policyVersionId, versionNo: 1, verificationRules: {}, provenance: {} });
    const r = await request(app).get('/api/v1/finance/entitlements/effective-policy')
      .set(bearer('reader'))
      .query({ legalEntityId, airportCode: 'han', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: '2026-06-01T00:00:00Z' });
    expect(r.status).toBe(200);
    expect(r.body.policy.id).toBe(policyVersionId);
    expect(svc.findEffectiveAirportSubsidyPolicy).toHaveBeenCalledWith({
      legalEntityId,
      airportCode: 'HAN',
      policyCode: 'AIRPORT_DISRUPTION_SUBSIDY',
      at: new Date('2026-06-01T00:00:00Z'),
    });
  });

  it('requires manage permission and synthetic-only verification payloads', async () => {
    const body = {
      legalEntityId,
      policyVersionId,
      passengerRef: 'SYN-PAX-001',
      airportCode: 'HAN',
      status: 'VERIFIED',
      requestKey: 'syn-request-001',
      verifiedAt: '2026-06-01T10:00:00Z',
      evidence: { synthetic: true },
      provenance: { synthetic: true },
    };
    expect((await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer('reader')).send(body)).status).toBe(403);
    expect((await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer('manager')).send({ ...body, passengerRef: 'REAL-PAX-001' })).status).toBe(422);
    expect((await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer('manager')).send({ ...body, evidence: {} })).body.error.code).toBe('SYNTHETIC_DATA_REQUIRED');

    svc.recordPassengerVerification.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000301', duplicate: false });
    const ok = await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer('manager')).send(body);
    expect(ok.status).toBe(201);
    expect(svc.recordPassengerVerification).toHaveBeenCalledWith(expect.objectContaining({
      legalEntityId,
      passengerRef: 'SYN-PAX-001',
      method: 'SYNTHETIC_DEMO_ASSERTION',
      evidence: { synthetic: true },
      provenance: { synthetic: true },
    }));
  });

  it('creates reservations only through the entitlement service contract', async () => {
    svc.createAirportSubsidyReservation.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000401' });
    const body = {
      legalEntityId,
      policyVersionId,
      verificationResultId: '00000000-0000-4000-8000-000000000301',
      passengerRef: 'SYN-PAX-001',
      airportCode: 'HAN',
      reservationRef: 'SYN-RES-001',
      provenance: { synthetic: true },
    };
    const r = await request(app).post('/api/v1/finance/entitlements/reservations').set(bearer('manager')).send(body);
    expect(r.status).toBe(201);
    expect(svc.createAirportSubsidyReservation).toHaveBeenCalledWith(body);
  });

  it('returns a stable 501 gate instead of querying finance tables directly for missing read contracts', async () => {
    const verification = await request(app).get('/api/v1/finance/entitlements/verifications/00000000-0000-4000-8000-000000000301').set(bearer('reader'));
    const reservation = await request(app).get('/api/v1/finance/entitlements/reservations/00000000-0000-4000-8000-000000000401').set(bearer('reader'));
    expect([verification.status, verification.body.error.code]).toEqual([501, 'ENTITLEMENT_READ_CONTRACT_UNAVAILABLE']);
    expect([reservation.status, reservation.body.error.code]).toEqual([501, 'ENTITLEMENT_READ_CONTRACT_UNAVAILABLE']);
  });

  it('converts entitlement domain errors into stable API errors', async () => {
    svc.findEffectiveAirportSubsidyPolicy.mockRejectedValue(new EntitlementNeutralError('ENTITLEMENT_POLICY_MISMATCH', 'mismatch'));
    const r = await request(app).get('/api/v1/finance/entitlements/effective-policy')
      .set(bearer('reader'))
      .query({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: '2026-06-01T00:00:00Z' });
    expect([r.status, r.body.error.code]).toEqual([409, 'ENTITLEMENT_POLICY_MISMATCH']);
  });
});
