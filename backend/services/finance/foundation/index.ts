import { randomUUID } from 'node:crypto';
import { json, type Db, withTransaction } from '../../../database/pg';

export const FINANCE_FOUNDATION_PERMISSIONS = [
  'finance:obligation:read',
  'finance:subsidy:manage',
  'finance:bank-account:manage',
  'finance:payout:request',
  'finance:payout:approve',
  'finance:payout:execute',
  'finance:reconcile',
  'finance:period:close',
  'finance:audit:read',
] as const;

export type FinanceFoundationPermission = (typeof FINANCE_FOUNDATION_PERMISSIONS)[number];
export type FinanceRoleCode = 'FINANCE_MAKER' | 'FINANCE_CHECKER' | 'TREASURY' | 'ACCOUNTANT' | 'AUDITOR' | 'PARTNER_FINANCE';

export class FinanceFoundationError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'FinanceFoundationError';
  }
}

const assertText = (value: string, field: string): void => {
  if (!value.trim()) throw new FinanceFoundationError('FOUNDATION_INVALID_INPUT', `${field} is required`);
};

export const assertDistinctActors = (makerRef: string, checkerRef: string): void => {
  assertText(makerRef, 'makerRef');
  assertText(checkerRef, 'checkerRef');
  if (makerRef === checkerRef) {
    throw new FinanceFoundationError('FOUNDATION_ROLE_SEPARATION', 'maker and checker must be different actors');
  }
};

export const normalizeFinancePermissions = (permissions: readonly string[]): FinanceFoundationPermission[] => {
  const allowed = new Set<string>(FINANCE_FOUNDATION_PERMISSIONS);
  const unique = [...new Set(permissions.map((permission) => permission.trim()).filter(Boolean))];
  const unknown = unique.filter((permission) => !allowed.has(permission));
  if (unknown.length) {
    throw new FinanceFoundationError('FOUNDATION_UNKNOWN_PERMISSION', `unknown finance permissions: ${unknown.join(', ')}`);
  }
  return unique.sort() as FinanceFoundationPermission[];
};

export const assertEffectiveWindow = (effectiveFrom: Date, effectiveTo?: Date): void => {
  if (Number.isNaN(effectiveFrom.getTime()) || (effectiveTo && Number.isNaN(effectiveTo.getTime()))) {
    throw new FinanceFoundationError('FOUNDATION_INVALID_EFFECTIVE_WINDOW', 'effective dates must be valid');
  }
  if (effectiveTo && effectiveTo <= effectiveFrom) {
    throw new FinanceFoundationError('FOUNDATION_INVALID_EFFECTIVE_WINDOW', 'effectiveTo must be after effectiveFrom');
  }
};

export async function setFinanceFoundationScope(tx: Db, legalEntityId: string): Promise<void> {
  assertText(legalEntityId, 'legalEntityId');
  await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [legalEntityId]);
}

export async function withFinanceFoundationScope<T>(legalEntityId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return withTransaction(async (tx) => {
    await setFinanceFoundationScope(tx, legalEntityId);
    return fn(tx);
  });
}

export interface RegisterLegalEntityInput {
  entityRef: string;
  displayName: string;
  legalName: string;
  jurisdictionCode?: string;
  registrationRef?: string;
  metadata?: Record<string, unknown>;
}

export async function registerLegalEntity(input: RegisterLegalEntityInput): Promise<{ id: string }> {
  assertText(input.entityRef, 'entityRef');
  assertText(input.displayName, 'displayName');
  assertText(input.legalName, 'legalName');
  const id = randomUUID();
  return withTransaction(async (tx) => {
    await setFinanceFoundationScope(tx, id);
    await tx.query(
      'INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)',
      [id, input.entityRef.trim(), input.displayName.trim()],
    );
    await tx.query(
      `INSERT INTO finance_legal_entity_profiles
       (legal_entity_id, legal_name, jurisdiction_code, registration_ref, metadata)
       VALUES ($1,$2,$3,$4,$5::jsonb)`,
      [id, input.legalName.trim(), input.jurisdictionCode?.trim() || null, input.registrationRef?.trim() || null, json(input.metadata ?? {})],
    );
    return { id };
  });
}

export async function createOperatingUnit(input: {
  legalEntityId: string;
  unitRef: string;
  displayName: string;
  unitKind?: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string }> {
  assertText(input.unitRef, 'unitRef');
  assertText(input.displayName, 'displayName');
  assertEffectiveWindow(input.effectiveFrom, input.effectiveTo);
  return withFinanceFoundationScope(input.legalEntityId, async (tx) => {
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_operating_units
       (legal_entity_id, unit_ref, display_name, unit_kind, effective_from, effective_to, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id`,
      [input.legalEntityId, input.unitRef.trim(), input.displayName.trim(), input.unitKind?.trim() || 'GENERIC', input.effectiveFrom, input.effectiveTo ?? null, json(input.metadata ?? {})],
    )).rows[0];
    if (!row) throw new FinanceFoundationError('FOUNDATION_CREATE_FAILED', 'operating unit was not created');
    return row;
  });
}

export async function listOperatingUnits(legalEntityId: string): Promise<Array<{ id: string; legalEntityId: string; unitRef: string; displayName: string }>> {
  return withFinanceFoundationScope(legalEntityId, async (tx) => (
    await tx.query<{ id: string; legalEntityId: string; unitRef: string; displayName: string }>(
      `SELECT id, legal_entity_id, unit_ref, display_name
       FROM finance_operating_units WHERE legal_entity_id = $1 ORDER BY unit_ref`,
      [legalEntityId],
    )
  ).rows);
}

export async function createFinanceContract(input: {
  scopeLegalEntityId: string;
  contractRef: string;
  partyALegalEntityId: string;
  partyBLegalEntityId: string;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string }> {
  assertText(input.contractRef, 'contractRef');
  if (input.scopeLegalEntityId !== input.partyALegalEntityId && input.scopeLegalEntityId !== input.partyBLegalEntityId) {
    throw new FinanceFoundationError('FOUNDATION_SCOPE_VIOLATION', 'scope legal entity must be a contract party');
  }
  if (input.partyALegalEntityId === input.partyBLegalEntityId) {
    throw new FinanceFoundationError('FOUNDATION_INVALID_INPUT', 'contract parties must be different legal entities');
  }
  return withFinanceFoundationScope(input.scopeLegalEntityId, async (tx) => {
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_contracts
       (contract_ref, party_a_legal_entity_id, party_b_legal_entity_id, metadata)
       VALUES ($1,$2,$3,$4::jsonb) RETURNING id`,
      [input.contractRef.trim(), input.partyALegalEntityId, input.partyBLegalEntityId, json(input.metadata ?? {})],
    )).rows[0];
    if (!row) throw new FinanceFoundationError('FOUNDATION_CREATE_FAILED', 'finance contract was not created');
    return row;
  });
}

export async function addContractVersion(input: {
  scopeLegalEntityId: string;
  contractId: string;
  versionNo: number;
  status?: 'DRAFT' | 'APPROVED';
  effectiveFrom: Date;
  effectiveTo?: Date;
  terms?: Record<string, unknown>;
  evidenceRef?: string;
  createdByActorRef: string;
  approvedByActorRef?: string;
}): Promise<{ id: string }> {
  assertEffectiveWindow(input.effectiveFrom, input.effectiveTo);
  assertText(input.createdByActorRef, 'createdByActorRef');
  const status = input.status ?? 'DRAFT';
  if (!Number.isInteger(input.versionNo) || input.versionNo <= 0) {
    throw new FinanceFoundationError('FOUNDATION_INVALID_INPUT', 'versionNo must be a positive integer');
  }
  if (status === 'APPROVED') {
    if (!input.approvedByActorRef) throw new FinanceFoundationError('FOUNDATION_INVALID_INPUT', 'approvedByActorRef is required for APPROVED version');
    assertDistinctActors(input.createdByActorRef, input.approvedByActorRef);
  }
  return withFinanceFoundationScope(input.scopeLegalEntityId, async (tx) => {
    const contract = (await tx.query<{ id: string }>(
      `SELECT id FROM finance_contracts
       WHERE id = $1 AND $2 IN (party_a_legal_entity_id, party_b_legal_entity_id)`,
      [input.contractId, input.scopeLegalEntityId],
    )).rows[0];
    if (!contract) throw new FinanceFoundationError('FOUNDATION_SCOPE_VIOLATION', 'contract is outside legal entity scope');
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_contract_versions
       (contract_id, version_no, status, effective_from, effective_to, terms, evidence_ref,
        created_by_actor_ref, approved_by_actor_ref, approved_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) RETURNING id`,
      [input.contractId, input.versionNo, status, input.effectiveFrom, input.effectiveTo ?? null, json(input.terms ?? {}), input.evidenceRef ?? null,
        input.createdByActorRef, input.approvedByActorRef ?? null, status === 'APPROVED' ? new Date() : null],
    )).rows[0];
    if (!row) throw new FinanceFoundationError('FOUNDATION_CREATE_FAILED', 'contract version was not created');
    return row;
  });
}

export async function findEffectiveContractVersion(input: {
  scopeLegalEntityId: string;
  contractId: string;
  at: Date;
}): Promise<{ id: string; versionNo: number; effectiveFrom: Date; effectiveTo?: Date; terms: Record<string, unknown> } | undefined> {
  return withFinanceFoundationScope(input.scopeLegalEntityId, async (tx) => (
    await tx.query<{ id: string; versionNo: number; effectiveFrom: Date; effectiveTo?: Date; terms: Record<string, unknown> }>(
      `SELECT v.id, v.version_no, v.effective_from, v.effective_to, v.terms
       FROM finance_contract_versions v
       JOIN finance_contracts c ON c.id = v.contract_id
       WHERE v.contract_id = $1 AND v.status = 'APPROVED'
         AND $2 IN (c.party_a_legal_entity_id, c.party_b_legal_entity_id)
         AND v.effective_from <= $3
         AND (v.effective_to IS NULL OR $3 < v.effective_to)
       ORDER BY v.effective_from DESC LIMIT 1`,
      [input.contractId, input.scopeLegalEntityId, input.at],
    )
  ).rows[0]);
}

export async function grantFinanceRole(input: {
  legalEntityId: string;
  principalRef: string;
  roleCode: FinanceRoleCode;
  permissions: readonly string[];
  effectiveFrom: Date;
  effectiveTo?: Date;
  grantedByRef: string;
}): Promise<{ id: string }> {
  assertText(input.principalRef, 'principalRef');
  assertText(input.grantedByRef, 'grantedByRef');
  assertEffectiveWindow(input.effectiveFrom, input.effectiveTo);
  const permissions = normalizeFinancePermissions(input.permissions);
  return withFinanceFoundationScope(input.legalEntityId, async (tx) => {
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_role_grants
       (legal_entity_id, principal_ref, role_code, permissions, effective_from, effective_to, granted_by_ref)
       VALUES ($1,$2,$3,$4::text[],$5,$6,$7) RETURNING id`,
      [input.legalEntityId, input.principalRef, input.roleCode, permissions, input.effectiveFrom, input.effectiveTo ?? null, input.grantedByRef],
    )).rows[0];
    if (!row) throw new FinanceFoundationError('FOUNDATION_CREATE_FAILED', 'finance role grant was not created');
    return row;
  });
}

export async function requestDualControl(input: {
  legalEntityId: string;
  actionRef: string;
  actionType: string;
  subjectRef: string;
  makerRef: string;
  payload?: Record<string, unknown>;
}): Promise<{ id: string }> {
  assertText(input.actionRef, 'actionRef');
  assertText(input.actionType, 'actionType');
  assertText(input.subjectRef, 'subjectRef');
  assertText(input.makerRef, 'makerRef');
  return withFinanceFoundationScope(input.legalEntityId, async (tx) => {
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_dual_control_actions
       (legal_entity_id, action_ref, action_type, subject_ref, maker_ref, payload)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING id`,
      [input.legalEntityId, input.actionRef, input.actionType, input.subjectRef, input.makerRef, json(input.payload ?? {})],
    )).rows[0];
    if (!row) throw new FinanceFoundationError('FOUNDATION_CREATE_FAILED', 'dual-control action was not created');
    return row;
  });
}

export async function decideDualControl(input: {
  legalEntityId: string;
  actionId: string;
  checkerRef: string;
  decision: 'APPROVED' | 'REJECTED';
}): Promise<void> {
  assertText(input.checkerRef, 'checkerRef');
  await withFinanceFoundationScope(input.legalEntityId, async (tx) => {
    const current = (await tx.query<{ makerRef: string }>(
      `SELECT maker_ref FROM finance_dual_control_actions
       WHERE id = $1 AND legal_entity_id = $2 AND status = 'PENDING' FOR UPDATE`,
      [input.actionId, input.legalEntityId],
    )).rows[0];
    if (!current) throw new FinanceFoundationError('FOUNDATION_CONFLICT', 'dual-control action is no longer pending in legal entity scope');
    assertDistinctActors(current.makerRef, input.checkerRef);
    const result = await tx.query(
      `UPDATE finance_dual_control_actions
       SET status = $3, checker_ref = $4, decided_at = now()
       WHERE id = $1 AND legal_entity_id = $2 AND status = 'PENDING'`,
      [input.actionId, input.legalEntityId, input.decision, input.checkerRef],
    );
    if (result.rowCount !== 1) throw new FinanceFoundationError('FOUNDATION_CONFLICT', 'dual-control decision lost a concurrent race');
  });
}

