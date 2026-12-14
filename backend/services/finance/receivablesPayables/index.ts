import { createHash } from 'node:crypto';
import { json, type Db, withTransaction } from '../../../database/pg';
import { setFinanceLegalEntityContext, writeFinanceAudit } from '../core';

export type DebtDirection = 'RECEIVABLE' | 'PAYABLE';
export type DebtState = 'EXPECTED' | 'CONFIRMED' | 'CANCELLED';
export type CollectionStatus = 'OPEN' | 'PARTIAL' | 'SETTLED';
export type CounterpartyType = 'PAYER' | 'AIRPORT' | 'HOTEL';
export type FinanceActor = { type: string; ref?: string };

export class OperationalDebtError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

const canonical = (v: unknown): string => JSON.stringify(v, Object.keys((v ?? {}) as object).sort());
const hash = (v: unknown): string => createHash('sha256').update(canonical(v)).digest('hex');

export interface OperationalDebtRow {
  id: string; legalEntityId: string; direction: DebtDirection; counterpartyType: CounterpartyType;
  counterpartyRef: string; sourceType: string; sourceRef: string; currency: string; expectedMinor: number;
  confirmedMinor: number; settledMinor: number; fundingVerifiedMinor: number; debtState: DebtState;
  collectionStatus: CollectionStatus; directCollection: boolean; airrestLiabilityExplicit: boolean; version: number;
}

async function scoped<T>(legalEntityId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return withTransaction(async (tx) => { await setFinanceLegalEntityContext(tx, legalEntityId); return fn(tx); });
}

export type CreateDebtInput = {
  legalEntityId: string; direction: DebtDirection; counterpartyType: CounterpartyType; counterpartyRef: string;
  sourceType: string; sourceRef: string; currency: string; expectedMinor: number; idempotencyKey: string;
  directCollection?: boolean; airrestLiabilityExplicit?: boolean; actor: FinanceActor; requestId?: string; metadata?: Record<string, unknown>;
};

export async function createOperationalDebt(input: CreateDebtInput): Promise<{ debt: OperationalDebtRow; duplicate: boolean }> {
  return scoped(input.legalEntityId, (tx) => createOperationalDebtIn(tx, input));
}

/** Như createOperationalDebt nhưng chạy trong transaction của caller (vd. cùng transaction với tạo booking để công nợ không bao giờ lệch booking). */
export async function createOperationalDebtIn(tx: Db, input: CreateDebtInput): Promise<{ debt: OperationalDebtRow; duplicate: boolean }> {
  await setFinanceLegalEntityContext(tx, input.legalEntityId);
  if (!Number.isSafeInteger(input.expectedMinor) || input.expectedMinor <= 0) throw new OperationalDebtError('INVALID_AMOUNT', 'expected amount must be a positive safe integer');
  if (input.direction === 'PAYABLE' && input.directCollection && !input.airrestLiabilityExplicit) throw new OperationalDebtError('DIRECT_COLLECTION_NO_LIABILITY', 'hotel direct collection cannot create AIRREST payable without explicit liability representation');
  const immutable = { direction: input.direction, counterpartyType: input.counterpartyType, counterpartyRef: input.counterpartyRef, sourceType: input.sourceType, sourceRef: input.sourceRef, currency: input.currency, expectedMinor: input.expectedMinor, directCollection: !!input.directCollection, airrestLiabilityExplicit: !!input.airrestLiabilityExplicit, metadata: input.metadata ?? {} };
  const payloadHash = hash(immutable);
  {
    const inserted = (await tx.query<OperationalDebtRow>(`INSERT INTO finance_operational_debts
      (legal_entity_id,direction,counterparty_type,counterparty_ref,source_type,source_ref,currency,expected_minor,direct_collection,airrest_liability_explicit,idempotency_key,payload_hash,metadata)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
      ON CONFLICT (legal_entity_id,idempotency_key) DO NOTHING RETURNING *`, [input.legalEntityId,input.direction,input.counterpartyType,input.counterpartyRef,input.sourceType,input.sourceRef,input.currency,input.expectedMinor,!!input.directCollection,!!input.airrestLiabilityExplicit,input.idempotencyKey,payloadHash,json(input.metadata ?? {})])).rows[0];
    if (inserted) {
      await writeFinanceAudit(tx,{legalEntityId:input.legalEntityId,actor:input.actor,action:'OPERATIONAL_DEBT_CREATED',entityType:'FINANCE_OPERATIONAL_DEBT',entityId:inserted.id,after:inserted,requestId:input.requestId});
      return { debt: inserted, duplicate: false };
    }
    const existing = (await tx.query<OperationalDebtRow & { payloadHash: string }>('SELECT * FROM finance_operational_debts WHERE legal_entity_id=$1 AND idempotency_key=$2 FOR UPDATE',[input.legalEntityId,input.idempotencyKey])).rows[0];
    if (!existing || existing.payloadHash !== payloadHash) throw new OperationalDebtError('IDEMPOTENCY_CONFLICT','idempotency key already exists with different debt data');
    return { debt: existing, duplicate: true };
  }
}

async function mutate(input: { legalEntityId: string; debtId: string; idempotencyKey: string; actor: FinanceActor; requestId?: string; action: string; amountMinor: number }, apply: (row: OperationalDebtRow) => Partial<OperationalDebtRow>) {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new OperationalDebtError('INVALID_AMOUNT','amount must be a positive safe integer');
  return scoped(input.legalEntityId, async (tx) => {
    const row = (await tx.query<OperationalDebtRow>('SELECT * FROM finance_operational_debts WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE',[input.debtId,input.legalEntityId])).rows[0];
    if (!row) throw new OperationalDebtError('NOT_FOUND','operational debt not found');
    const eventType = `OPERATIONAL_DEBT_${input.action}`;
    const eventPayload = { debtId: input.debtId, amountMinor: input.amountMinor };
    const eventHash = hash(eventPayload);
    const event = await tx.query<{ payloadHash: string }>(`INSERT INTO finance_events (legal_entity_id,event_type,source_type,source_id,idempotency_key,payload_hash,payload,occurred_at,effective_at)
      VALUES ($1,$2,'FINANCE_OPERATIONAL_DEBT',$3,$4,$5,$6::jsonb,now(),now()) ON CONFLICT (legal_entity_id,event_type,idempotency_key) DO NOTHING RETURNING payload_hash`,[input.legalEntityId,eventType,input.debtId,input.idempotencyKey,eventHash,json(eventPayload)]);
    if (!event.rows[0]) {
      const prior=(await tx.query<{ payloadHash: string }>('SELECT payload_hash FROM finance_events WHERE legal_entity_id=$1 AND event_type=$2 AND idempotency_key=$3',[input.legalEntityId,eventType,input.idempotencyKey])).rows[0];
      if (!prior || prior.payloadHash !== eventHash) throw new OperationalDebtError('IDEMPOTENCY_CONFLICT','idempotency key already exists with different operation data');
      return { debt: row, duplicate: true };
    }
    const changes = apply(row);
    const next = (await tx.query<OperationalDebtRow>(`UPDATE finance_operational_debts SET confirmed_minor=COALESCE($3,confirmed_minor), settled_minor=COALESCE($4,settled_minor), funding_verified_minor=COALESCE($5,funding_verified_minor), debt_state=COALESCE($6,debt_state), collection_status=COALESCE($7,collection_status), version=version+1, updated_at=now() WHERE id=$1 AND legal_entity_id=$2 RETURNING *`,[input.debtId,input.legalEntityId,changes.confirmedMinor ?? null,changes.settledMinor ?? null,changes.fundingVerifiedMinor ?? null,changes.debtState ?? null,changes.collectionStatus ?? null])).rows[0]!;
    await writeFinanceAudit(tx,{legalEntityId:input.legalEntityId,actor:input.actor,action:eventType,entityType:'FINANCE_OPERATIONAL_DEBT',entityId:input.debtId,before:row,after:next,requestId:input.requestId});
    return { debt: next, duplicate: false };
  });
}

export const confirmDebt = (input: { legalEntityId:string; debtId:string; confirmedMinor:number; idempotencyKey:string; actor:FinanceActor; requestId?:string }) => mutate({ ...input, amountMinor: input.confirmedMinor, action:'CONFIRMED' }, row => {
  if (row.debtState === 'CANCELLED') throw new OperationalDebtError('INVALID_STATE','cancelled debt cannot be confirmed');
  if (input.confirmedMinor > row.expectedMinor) throw new OperationalDebtError('CONFIRMED_EXCEEDS_EXPECTED','confirmed amount exceeds expected debt');
  return { confirmedMinor: input.confirmedMinor, debtState:'CONFIRMED', collectionStatus:'OPEN' };
});

export const cancelDebt = (input: { legalEntityId:string; debtId:string; idempotencyKey:string; actor:FinanceActor; requestId?:string; amountMinor: number }) => mutate({ ...input, action:'CANCELLED' }, row => {
  if (row.debtState !== 'EXPECTED') throw new OperationalDebtError('INVALID_STATE','only an expected (not yet recognized) debt can be cancelled');
  return { debtState:'CANCELLED' };
});

export const verifyFunding = (input: { legalEntityId:string; debtId:string; amountMinor:number; idempotencyKey:string; actor:FinanceActor; requestId?:string }) => mutate({ ...input, action:'FUNDING_VERIFIED' }, row => {
  if (row.direction !== 'PAYABLE') throw new OperationalDebtError('NOT_PAYABLE','funding verification applies only to payables');
  if (row.debtState !== 'CONFIRMED') throw new OperationalDebtError('DEBT_NOT_CONFIRMED','payable must be confirmed before funding verification');
  return { fundingVerifiedMinor: Math.min(row.confirmedMinor, row.fundingVerifiedMinor + input.amountMinor) };
});

export const recordSettlement = (input: { legalEntityId:string; debtId:string; amountMinor:number; idempotencyKey:string; actor:FinanceActor; requestId?:string }) => mutate({ ...input, action:'SETTLED' }, row => {
  if (row.debtState !== 'CONFIRMED') throw new OperationalDebtError('DEBT_NOT_CONFIRMED','debt must be confirmed before settlement');
  const next = row.settledMinor + input.amountMinor;
  if (next > row.confirmedMinor) throw new OperationalDebtError('OVER_SETTLEMENT','settlement exceeds confirmed debt');
  if (row.direction === 'PAYABLE' && next > row.fundingVerifiedMinor) throw new OperationalDebtError('PAYABLE_NOT_FUNDED','payable settlement exceeds verified funding');
  return { settledMinor: next, collectionStatus: next === row.confirmedMinor ? 'SETTLED' : 'PARTIAL' };
});

export async function getOperationalDebt(legalEntityId: string, debtId: string) {
  return scoped(legalEntityId, async tx => (await tx.query<OperationalDebtRow>('SELECT * FROM finance_operational_debts WHERE id=$1 AND legal_entity_id=$2',[debtId,legalEntityId])).rows[0]);
}

export function payableEligible(row: Pick<OperationalDebtRow,'direction'|'debtState'|'confirmedMinor'|'settledMinor'|'fundingVerifiedMinor'>): boolean {
  return row.direction === 'PAYABLE' && row.debtState === 'CONFIRMED' && row.fundingVerifiedMinor > row.settledMinor && row.fundingVerifiedMinor >= row.confirmedMinor;
}
