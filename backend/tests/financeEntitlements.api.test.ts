import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { financeEntitlementsRouter } from '../api/modules/financeEntitlements/financeEntitlements.router';
import { errorHandler } from '../api/middleware/errorHandler';
import { createAirportSubsidyPolicyVersion } from '../services/finance/entitlement';
import { closeDb, db, freshDb, mkAdmin } from './support/db';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

run('P3 Finance Entitlements API', () => {
  const app = express().use(express.json()).use('/api/v1/finance/entitlements', financeEntitlementsRouter).use(errorHandler);
  let reader = '';
  let manager = '';
  let legalEntityId = '';
  let policyVersionId = '';

  beforeAll(async () => {
    await freshDb({ roles: true });
    reader = (await mkAdmin(['admin:payer:read'])).token;
    manager = (await mkAdmin(['admin:payer:read', 'admin:payer:manage'])).token;
  });

  beforeEach(async () => {
    await db.query(`TRUNCATE TABLE finance_airport_subsidy_reservations, finance_passenger_verification_results,
      finance_airport_subsidy_policy_versions, finance_legal_entities RESTART IDENTITY CASCADE`);
    legalEntityId = randomUUID();
    await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [legalEntityId, `API-${legalEntityId}`, 'Synthetic API Entity']);
    policyVersionId = (await createAirportSubsidyPolicyVersion({
      legalEntityId,
      airportCode: 'HAN',
      policyCode: 'AIRPORT_DISRUPTION_SUBSIDY',
      versionNo: 1,
      status: 'ACTIVE',
      effectiveFrom: new Date('2026-01-01T00:00:00Z'),
      verificationRules: { synthetic: true },
      provenance: { synthetic: true },
      createdByActorRef: 'SYN-API-MAKER',
    })).id;
  });

  afterAll(async () => closeDb());

  it('serves effective-policy publicly with minimal fields, while write endpoints still require auth', async () => {
    const r = await request(app).get('/api/v1/finance/entitlements/effective-policy')
      .query({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: '2026-06-01T00:00:00Z' });
    expect(r.status).toBe(200);
    expect(r.body.policy).toEqual({ id: policyVersionId, versionNo: 1 });
    expect((await request(app).post('/api/v1/finance/entitlements/verifications').send({})).status).toBe(401);
  });

  it('resolves the effective airport policy through the entitlement service', async () => {
    const r = await request(app).get('/api/v1/finance/entitlements/effective-policy')
      .set(bearer(reader))
      .query({ legalEntityId, airportCode: 'han', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: '2026-06-01T00:00:00Z' });
    expect(r.status).toBe(200);
    expect(r.body.policy).toMatchObject({ id: policyVersionId, versionNo: 1 });
  });

  it('records only synthetic verification results and replays request keys idempotently', async () => {
    const body = {
      legalEntityId,
      policyVersionId,
      passengerRef: 'SYN-PAX-API-001',
      airportCode: 'HAN',
      status: 'VERIFIED',
      requestKey: 'syn-api-verify-001',
      verifiedAt: '2026-06-01T10:00:00Z',
      evidence: { synthetic: true, bookingRef: 'SYN-BKG-001' },
      provenance: { synthetic: true, source: 'api-test' },
    };
    const first = await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer(manager)).send(body);
    expect(first.status).toBe(201);
    const replay = await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer(manager)).send(body);
    expect(replay.status).toBe(200);
    expect(replay.body.verification).toEqual({ id: first.body.verification.id, duplicate: true });
    expect((await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer(manager)).send({ ...body, passengerRef: 'REAL-PAX-001' })).status).toBe(422);
    expect((await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer(manager)).send({ ...body, requestKey: 'syn-api-verify-002', evidence: {} })).body.error.code).toBe('SYNTHETIC_DATA_REQUIRED');
  });

  it('creates a reservation only from a matching VERIFIED result and exposes no transition endpoint', async () => {
    const verification = await request(app).post('/api/v1/finance/entitlements/verifications').set(bearer(manager)).send({
      legalEntityId, policyVersionId, passengerRef: 'SYN-PAX-API-002', airportCode: 'HAN', status: 'VERIFIED',
      requestKey: 'syn-api-verify-003', verifiedAt: '2026-06-01T10:00:00Z', evidence: { synthetic: true }, provenance: { synthetic: true },
    });
    const r = await request(app).post('/api/v1/finance/entitlements/reservations').set(bearer(manager)).send({
      legalEntityId,
      policyVersionId,
      verificationResultId: verification.body.verification.id,
      passengerRef: 'SYN-PAX-API-002',
      airportCode: 'HAN',
      reservationRef: 'SYN-RES-API-001',
      provenance: { synthetic: true, source: 'api-test' },
    });
    expect(r.status).toBe(201);
    expect(r.body.reservation.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect((await request(app).post(`/api/v1/finance/entitlements/reservations/${r.body.reservation.id}/consume`).set(bearer(manager)).send({})).status).toBe(404);
  });

  it('keeps read endpoints explicit until the entitlement service provides read contracts', async () => {
    const a = await request(app).get(`/api/v1/finance/entitlements/verifications/${randomUUID()}`).set(bearer(reader));
    const b = await request(app).get(`/api/v1/finance/entitlements/reservations/${randomUUID()}`).set(bearer(reader));
    expect([a.status, a.body.error.code]).toEqual([501, 'ENTITLEMENT_READ_CONTRACT_UNAVAILABLE']);
    expect([b.status, b.body.error.code]).toEqual([501, 'ENTITLEMENT_READ_CONTRACT_UNAVAILABLE']);
  });
});
