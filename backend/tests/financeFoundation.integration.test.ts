import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import {
  addContractVersion,
  createFinanceContract,
  createOperatingUnit,
  decideDualControl,
  findEffectiveContractVersion,
  grantFinanceRole,
  listOperatingUnits,
  registerLegalEntity,
  requestDualControl,
} from '../services/finance/foundation';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

async function entity(label: string) {
  return registerLegalEntity({
    entityRef: `FOUND-${label}-${randomUUID()}`,
    displayName: `Foundation ${label}`,
    legalName: `Foundation Legal ${label}`,
    jurisdictionCode: 'TEST',
  });
}

run('Sprint 01 Finance Foundation integration/security/concurrency', () => {
  beforeAll(async () => freshDb());
  beforeEach(async () => {
    await db.query(`TRUNCATE TABLE finance_dual_control_actions, finance_role_grants,
      finance_contract_versions, finance_contracts, finance_operating_units,
      finance_legal_entity_profiles, finance_legal_entities RESTART IDENTITY CASCADE`);
  });
  afterAll(async () => closeDb());

  it('P0-TC01 resolves two consecutive approved contract versions by effective timestamp', async () => {
    const a = await entity('A');
    const b = await entity('B');
    const contract = await createFinanceContract({ scopeLegalEntityId: a.id, contractRef: `C-${randomUUID()}`, partyALegalEntityId: a.id, partyBLegalEntityId: b.id });
    await addContractVersion({ scopeLegalEntityId: a.id, contractId: contract.id, versionNo: 1, status: 'APPROVED', effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveTo: new Date('2026-07-01T00:00:00Z'), terms: { synthetic: 'v1' }, createdByActorRef: 'maker-v1', approvedByActorRef: 'checker-v1' });
    await addContractVersion({ scopeLegalEntityId: b.id, contractId: contract.id, versionNo: 2, status: 'APPROVED', effectiveFrom: new Date('2026-07-01T00:00:00Z'), terms: { synthetic: 'v2' }, createdByActorRef: 'maker-v2', approvedByActorRef: 'checker-v2' });
    expect((await findEffectiveContractVersion({ scopeLegalEntityId: a.id, contractId: contract.id, at: new Date('2026-06-30T23:59:59Z') }))?.versionNo).toBe(1);
    expect((await findEffectiveContractVersion({ scopeLegalEntityId: b.id, contractId: contract.id, at: new Date('2026-07-01T00:00:00Z') }))?.versionNo).toBe(2);
  });

  it('P0-TC02 serializes concurrent overlapping approved versions and accepts exactly one', async () => {
    const a = await entity('A');
    const b = await entity('B');
    const contract = await createFinanceContract({ scopeLegalEntityId: a.id, contractRef: `C-${randomUUID()}`, partyALegalEntityId: a.id, partyBLegalEntityId: b.id });
    const results = await Promise.allSettled([
      addContractVersion({ scopeLegalEntityId: a.id, contractId: contract.id, versionNo: 1, status: 'APPROVED', effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveTo: new Date('2026-12-31T00:00:00Z'), createdByActorRef: 'maker-1', approvedByActorRef: 'checker-1' }),
      addContractVersion({ scopeLegalEntityId: a.id, contractId: contract.id, versionNo: 2, status: 'APPROVED', effectiveFrom: new Date('2026-06-01T00:00:00Z'), effectiveTo: new Date('2027-01-01T00:00:00Z'), createdByActorRef: 'maker-2', approvedByActorRef: 'checker-2' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_contract_versions WHERE contract_id = $1', [contract.id])).rows[0]!.n).toBe(1);
  });

  it('DB invariant rejects an APPROVED contract version when maker and approver are the same actor', async () => {
    const a = await entity('A');
    const b = await entity('B');
    const contract = await createFinanceContract({ scopeLegalEntityId: a.id, contractRef: `C-${randomUUID()}`, partyALegalEntityId: a.id, partyBLegalEntityId: b.id });
    await expect(db.query(
      `INSERT INTO finance_contract_versions
       (contract_id, version_no, status, effective_from, created_by_actor_ref, approved_by_actor_ref, approved_at)
       VALUES ($1,1,'APPROVED',$2,$3,$3,now())`,
      [contract.id, new Date('2026-01-01T00:00:00Z'), 'same-actor'],
    )).rejects.toMatchObject({ code: '23514' });
  });

  it('server-side legal-entity scope does not return another entity operating unit', async () => {
    const a = await entity('A');
    const b = await entity('B');
    await createOperatingUnit({ legalEntityId: a.id, unitRef: 'A-UNIT', displayName: 'A Unit', effectiveFrom: new Date('2026-01-01T00:00:00Z') });
    await createOperatingUnit({ legalEntityId: b.id, unitRef: 'B-UNIT', displayName: 'B Unit', effectiveFrom: new Date('2026-01-01T00:00:00Z') });
    expect((await listOperatingUnits(a.id)).map((row) => row.unitRef)).toEqual(['A-UNIT']);
  });

  it('RLS blocks a restricted DB role scoped to entity A from reading entity B foundation rows, contracts, and versions', async () => {
    const a = await entity('A');
    const b = await entity('B');
    const c = await entity('C');
    await createOperatingUnit({ legalEntityId: a.id, unitRef: 'A-UNIT', displayName: 'A Unit', effectiveFrom: new Date('2026-01-01T00:00:00Z') });
    await createOperatingUnit({ legalEntityId: b.id, unitRef: 'B-UNIT', displayName: 'B Unit', effectiveFrom: new Date('2026-01-01T00:00:00Z') });
    const visibleContract = await createFinanceContract({ scopeLegalEntityId: a.id, contractRef: `A-B-${randomUUID()}`, partyALegalEntityId: a.id, partyBLegalEntityId: b.id });
    const hiddenContract = await createFinanceContract({ scopeLegalEntityId: b.id, contractRef: `B-C-${randomUUID()}`, partyALegalEntityId: b.id, partyBLegalEntityId: c.id });
    await addContractVersion({ scopeLegalEntityId: a.id, contractId: visibleContract.id, versionNo: 1, status: 'APPROVED', effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdByActorRef: 'maker-visible', approvedByActorRef: 'checker-visible' });
    await addContractVersion({ scopeLegalEntityId: b.id, contractId: hiddenContract.id, versionNo: 1, status: 'APPROVED', effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdByActorRef: 'maker-hidden', approvedByActorRef: 'checker-hidden' });
    const role = `foundation_rls_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const password = `P-${randomUUID()}`;
    await db.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password.replaceAll("'", "''")}'`);
    await db.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await db.query(`GRANT SELECT ON finance_legal_entity_profiles, finance_operating_units, finance_contracts,
      finance_contract_versions, finance_role_grants, finance_dual_control_actions TO ${role}`);
    const url = new URL(process.env.DATABASE_URL!);
    url.username = role;
    url.password = password;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query(`SET app.finance_legal_entity_id = '${a.id}'`);
      const rows = await client.query('SELECT legal_entity_id, unit_ref FROM finance_operating_units ORDER BY unit_ref');
      expect(rows.rows).toEqual([{ legal_entity_id: a.id, unit_ref: 'A-UNIT' }]);
      expect((await client.query('SELECT id FROM finance_operating_units WHERE legal_entity_id = $1', [b.id])).rows).toHaveLength(0);
      expect((await client.query('SELECT id FROM finance_contracts ORDER BY id')).rows.map((row) => row.id)).toEqual([visibleContract.id]);
      expect((await client.query('SELECT contract_id FROM finance_contract_versions ORDER BY contract_id')).rows.map((row) => row.contract_id)).toEqual([visibleContract.id]);
      expect((await client.query('SELECT id FROM finance_contracts WHERE id = $1', [hiddenContract.id])).rows).toHaveLength(0);
      expect((await client.query('SELECT contract_id FROM finance_contract_versions WHERE contract_id = $1', [hiddenContract.id])).rows).toHaveLength(0);
    } finally {
      await client.end();
      await db.query(`REVOKE ALL PRIVILEGES ON finance_legal_entity_profiles, finance_operating_units, finance_contracts,
        finance_contract_versions, finance_role_grants, finance_dual_control_actions FROM ${role}`);
      await db.query(`REVOKE USAGE ON SCHEMA public FROM ${role}`);
      await db.query(`DROP ROLE ${role}`);
    }
  });

  it('finance role grants are entity scoped and only use the neutral permission catalog', async () => {
    const a = await entity('A');
    const b = await entity('B');
    await grantFinanceRole({ legalEntityId: a.id, principalRef: 'account-1', roleCode: 'FINANCE_MAKER', permissions: ['finance:obligation:read', 'finance:audit:read'], effectiveFrom: new Date('2026-01-01T00:00:00Z'), grantedByRef: 'admin-1' });
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_role_grants WHERE legal_entity_id = $1', [a.id])).rows[0]!.n).toBe(1);
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_role_grants WHERE legal_entity_id = $1', [b.id])).rows[0]!.n).toBe(0);
  });

  it('dual-control enforces distinct actors and concurrent decisions produce one winner', async () => {
    const a = await entity('A');
    const action = await requestDualControl({ legalEntityId: a.id, actionRef: `ACT-${randomUUID()}`, actionType: 'SYNTHETIC_SENSITIVE_ACTION', subjectRef: 'synthetic-subject', makerRef: 'maker-1' });
    await expect(decideDualControl({ legalEntityId: a.id, actionId: action.id, checkerRef: 'maker-1', decision: 'APPROVED' })).rejects.toMatchObject({ code: 'FOUNDATION_ROLE_SEPARATION' });
    const results = await Promise.allSettled([
      decideDualControl({ legalEntityId: a.id, actionId: action.id, checkerRef: 'checker-1', decision: 'APPROVED' }),
      decideDualControl({ legalEntityId: a.id, actionId: action.id, checkerRef: 'checker-2', decision: 'APPROVED' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    const row = (await db.query<{ status: string; checkerRef: string }>('SELECT status, checker_ref FROM finance_dual_control_actions WHERE id = $1', [action.id])).rows[0]!;
    expect(row.status).toBe('APPROVED');
    expect(['checker-1', 'checker-2']).toContain(row.checkerRef);
  });
});

