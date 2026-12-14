import { randomUUID } from 'node:crypto';
import { json, type Db, withTransaction } from '../../../database/pg';
import { canonicalJson, FinanceCoreError, setFinanceLegalEntityContext, sha256 } from '../core';

export class PaymentAllocationError extends FinanceCoreError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = 'PaymentAllocationError';
  }
}

export interface CashTransactionInput {
  legalEntityId: string;
  flowDirection: 'INCOMING' | 'OUTGOING';
  sourceType: string;
  sourceRef: string;
  externalReference?: string;
  currency: string;
  amountMinor: number;
  occurredAt: Date;
  valueAt?: Date;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}

export interface AllocationBucketInput {
  legalEntityId: string;
  bucketRef: string;
  bucketKind?: 'RESERVATION' | 'REFERENCE';
  currency: string;
  capacityMinor?: number;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}

export interface AllocationRequest {
  bucketId: string;
  amountMinor: number;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}

export interface AllocationResult {
  cashTransactionId: string;
  transactionAmountMinor: number;
  allocatedMinor: number;
  unmatchedMinor: number;
  classification: 'EXACT' | 'PARTIAL' | 'UNMATCHED';
  allocationIds: string[];
  duplicateAllocationIds: string[];
}

const assertText = (value: string, field: string) => {
  if (!value.trim()) throw new PaymentAllocationError('INVALID_INPUT', `${field} is required`);
};
const money = (value: number, field: string, allowZero = false) => {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new PaymentAllocationError('INVALID_MONEY', `${field} must be a ${allowZero ? 'non-negative' : 'positive'} safe integer minor-unit amount`);
  }
};
const currency = (value: string) => {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) throw new PaymentAllocationError('INVALID_CURRENCY', 'currency must be ISO-4217 style uppercase code');
  return normalized;
};

export async function createCashTransaction(input: CashTransactionInput): Promise<{ id: string; duplicate: boolean }> {
  assertText(input.sourceType, 'sourceType');
  assertText(input.sourceRef, 'sourceRef');
  assertText(input.idempotencyKey, 'idempotencyKey');
  money(input.amountMinor, 'amountMinor');
  const ccy = currency(input.currency);
  const immutablePayload = {
    flowDirection: input.flowDirection,
    sourceType: input.sourceType.trim(),
    sourceRef: input.sourceRef.trim(),
    externalReference: input.externalReference ?? null,
    currency: ccy,
    amountMinor: input.amountMinor,
    occurredAt: input.occurredAt.toISOString(),
    valueAt: input.valueAt?.toISOString() ?? null,
    metadata: input.metadata ?? {},
  };
  const payloadHash = sha256(immutablePayload);

  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_cash_transactions (
         legal_entity_id, flow_direction, source_type, source_ref, external_reference,
         currency, amount_minor, occurred_at, value_at, idempotency_key, payload_hash, metadata
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)
       ON CONFLICT (legal_entity_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [input.legalEntityId, input.flowDirection, input.sourceType.trim(), input.sourceRef.trim(), input.externalReference ?? null,
        ccy, input.amountMinor, input.occurredAt, input.valueAt ?? null, input.idempotencyKey.trim(), payloadHash, json(input.metadata ?? {})],
    )).rows[0];
    if (row) return { id: row.id, duplicate: false };

    const existing = (await tx.query<{ id: string; payloadHash: string }>(
      `SELECT id, payload_hash FROM finance_cash_transactions
       WHERE legal_entity_id = $1 AND idempotency_key = $2 FOR UPDATE`,
      [input.legalEntityId, input.idempotencyKey.trim()],
    )).rows[0];
    if (!existing) throw new PaymentAllocationError('IDEMPOTENCY_LOOKUP_FAILED', 'cash transaction idempotency row disappeared');
    if (existing.payloadHash !== payloadHash) throw new PaymentAllocationError('IDEMPOTENCY_CONFLICT', 'cash transaction idempotency key has different immutable data');
    return { id: existing.id, duplicate: true };
  });
}

export async function createAllocationBucket(input: AllocationBucketInput): Promise<{ id: string; duplicate: boolean }> {
  assertText(input.bucketRef, 'bucketRef');
  assertText(input.idempotencyKey, 'idempotencyKey');
  if (input.capacityMinor !== undefined) money(input.capacityMinor, 'capacityMinor');
  const ccy = currency(input.currency);
  const kind = input.bucketKind ?? 'RESERVATION';
  const signature = sha256({ bucketRef: input.bucketRef.trim(), bucketKind: kind, currency: ccy, capacityMinor: input.capacityMinor ?? null, metadata: input.metadata ?? {} });

  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_allocation_buckets (legal_entity_id, bucket_ref, bucket_kind, currency, capacity_minor, idempotency_key, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
       ON CONFLICT (legal_entity_id, idempotency_key) DO NOTHING RETURNING id`,
      [input.legalEntityId, input.bucketRef.trim(), kind, ccy, input.capacityMinor ?? null, input.idempotencyKey.trim(), json({ ...(input.metadata ?? {}), _fis02Signature: signature })],
    )).rows[0];
    if (row) return { id: row.id, duplicate: false };
    const existing = (await tx.query<{ id: string; bucketRef: string; bucketKind: string; currency: string; capacityMinor?: number; metadata: Record<string, unknown> }>(
      `SELECT id, bucket_ref, bucket_kind, currency, capacity_minor, metadata FROM finance_allocation_buckets
       WHERE legal_entity_id=$1 AND idempotency_key=$2 FOR UPDATE`,
      [input.legalEntityId, input.idempotencyKey.trim()],
    )).rows[0];
    if (!existing) throw new PaymentAllocationError('IDEMPOTENCY_LOOKUP_FAILED', 'allocation bucket idempotency row disappeared');
    if (existing.metadata?._fis02Signature !== signature) throw new PaymentAllocationError('IDEMPOTENCY_CONFLICT', 'allocation bucket idempotency key has different immutable data');
    return { id: existing.id, duplicate: true };
  });
}

async function upsertUnmatched(tx: Db, legalEntityId: string, cashTransactionId: string, unmatchedMinor: number, ccy: string, reasonCode: string) {
  if (unmatchedMinor <= 0) {
    await tx.query(
      `INSERT INTO finance_unmatched_cash_queue (
         legal_entity_id, cash_transaction_id, unmatched_minor, currency, status,
         reason_code, lease_until, claim_token, resolved_at
       ) VALUES ($1,$2,0,$3,'RESOLVED',$4,NULL,NULL,now())
       ON CONFLICT (cash_transaction_id) DO UPDATE SET
         unmatched_minor=0,
         currency=EXCLUDED.currency,
         status='RESOLVED',
         reason_code=EXCLUDED.reason_code,
         lease_until=NULL,
         claim_token=NULL,
         resolved_at=COALESCE(finance_unmatched_cash_queue.resolved_at, now()),
         updated_at=now()`,
      [legalEntityId, cashTransactionId, ccy, reasonCode],
    );
    return;
  }
  await tx.query(
    `INSERT INTO finance_unmatched_cash_queue (legal_entity_id, cash_transaction_id, unmatched_minor, currency, reason_code)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (cash_transaction_id) DO UPDATE SET
       unmatched_minor=EXCLUDED.unmatched_minor,
       currency=EXCLUDED.currency,
       status='OPEN', reason_code=EXCLUDED.reason_code,
       lease_until=NULL, claim_token=NULL, resolved_at=NULL, updated_at=now()`,
    [legalEntityId, cashTransactionId, unmatchedMinor, ccy, reasonCode],
  );
}

export async function allocatePayment(
  legalEntityId: string,
  cashTransactionId: string,
  requests: AllocationRequest[],
): Promise<AllocationResult> {
  for (const [i, request] of requests.entries()) {
    assertText(request.bucketId, `requests[${i}].bucketId`);
    assertText(request.idempotencyKey, `requests[${i}].idempotencyKey`);
    money(request.amountMinor, `requests[${i}].amountMinor`);
  }
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, legalEntityId);
    const cash = (await tx.query<{ amountMinor: number; currency: string }>(
      `SELECT amount_minor, currency FROM finance_cash_transactions
       WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE`,
      [cashTransactionId, legalEntityId],
    )).rows[0];
    if (!cash) throw new PaymentAllocationError('CASH_TRANSACTION_NOT_FOUND', 'cash transaction not found');

    const allocationIds: string[] = [];
    const duplicateAllocationIds: string[] = [];
    for (const request of requests) {
      const ccy = cash.currency;
      const existing = (await tx.query<{ id: string; cashTransactionId: string; bucketId: string; amountMinor: number; currency: string; metadata: Record<string, unknown> }>(
        `SELECT id, cash_transaction_id, bucket_id, amount_minor, currency, metadata
         FROM finance_payment_allocations
         WHERE legal_entity_id=$1 AND idempotency_key=$2
         FOR UPDATE`,
        [legalEntityId, request.idempotencyKey.trim()],
      )).rows[0];
      if (existing) {
        if (existing.cashTransactionId !== cashTransactionId || existing.bucketId !== request.bucketId || existing.amountMinor !== request.amountMinor || existing.currency !== ccy || canonicalJson(existing.metadata) !== canonicalJson(request.metadata ?? {})) {
          throw new PaymentAllocationError('IDEMPOTENCY_CONFLICT', 'allocation idempotency key has different immutable data');
        }
        allocationIds.push(existing.id);
        duplicateAllocationIds.push(existing.id);
        continue;
      }

      const inserted = (await tx.query<{ id: string }>(
        `INSERT INTO finance_payment_allocations (legal_entity_id, cash_transaction_id, bucket_id, amount_minor, currency, idempotency_key, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
         ON CONFLICT (legal_entity_id, idempotency_key) DO NOTHING RETURNING id`,
        [legalEntityId, cashTransactionId, request.bucketId, request.amountMinor, ccy, request.idempotencyKey.trim(), json(request.metadata ?? {})],
      )).rows[0];
      if (inserted) {
        allocationIds.push(inserted.id);
        continue;
      }
      const conflicted = (await tx.query<{ id: string; cashTransactionId: string; bucketId: string; amountMinor: number; currency: string; metadata: Record<string, unknown> }>(
        `SELECT id, cash_transaction_id, bucket_id, amount_minor, currency, metadata
         FROM finance_payment_allocations WHERE legal_entity_id=$1 AND idempotency_key=$2 FOR UPDATE`,
        [legalEntityId, request.idempotencyKey.trim()],
      )).rows[0];
      if (!conflicted) throw new PaymentAllocationError('IDEMPOTENCY_LOOKUP_FAILED', 'allocation idempotency row disappeared');
      if (conflicted.cashTransactionId !== cashTransactionId || conflicted.bucketId !== request.bucketId || conflicted.amountMinor !== request.amountMinor || conflicted.currency !== ccy || canonicalJson(conflicted.metadata) !== canonicalJson(request.metadata ?? {})) {
        throw new PaymentAllocationError('IDEMPOTENCY_CONFLICT', 'allocation idempotency key has different immutable data');
      }
      allocationIds.push(conflicted.id);
      duplicateAllocationIds.push(conflicted.id);
    }

    const allocatedMinor = (await tx.query<{ n: number }>(
      `SELECT COALESCE(sum(amount_minor),0)::bigint AS n FROM finance_payment_allocations
       WHERE legal_entity_id=$1 AND cash_transaction_id=$2`,
      [legalEntityId, cashTransactionId],
    )).rows[0]!.n;
    const unmatchedMinor = cash.amountMinor - allocatedMinor;
    money(unmatchedMinor, 'unmatchedMinor', true);
    await upsertUnmatched(tx, legalEntityId, cashTransactionId, unmatchedMinor, cash.currency, requests.length === 0 ? 'NO_ALLOCATION' : 'REMAINDER');
    return {
      cashTransactionId,
      transactionAmountMinor: cash.amountMinor,
      allocatedMinor,
      unmatchedMinor,
      classification: allocatedMinor === 0 ? 'UNMATCHED' : unmatchedMinor === 0 ? 'EXACT' : 'PARTIAL',
      allocationIds,
      duplicateAllocationIds,
    };
  });
}

export async function claimUnmatchedCash(legalEntityId: string, limit = 10, leaseSeconds = 30) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new PaymentAllocationError('INVALID_LIMIT', 'limit must be 1..100');
  if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds < 1 || leaseSeconds > 3600) throw new PaymentAllocationError('INVALID_LEASE', 'leaseSeconds must be 1..3600');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, legalEntityId);
    const token = randomUUID();
    return (await tx.query<{ id: string; cashTransactionId: string; unmatchedMinor: number; currency: string; reasonCode: string; claimToken: string }>(
      `WITH candidates AS (
         SELECT id FROM finance_unmatched_cash_queue
         WHERE legal_entity_id=$1 AND (status='OPEN' OR (status='CLAIMED' AND lease_until < now()))
         ORDER BY created_at, id
         FOR UPDATE SKIP LOCKED LIMIT $2
       )
       UPDATE finance_unmatched_cash_queue q SET status='CLAIMED', claim_token=$3, lease_until=now()+($4 * interval '1 second'), updated_at=now()
       FROM candidates c WHERE q.id=c.id
       RETURNING q.id, q.cash_transaction_id, q.unmatched_minor, q.currency, q.reason_code, q.claim_token`,
      [legalEntityId, limit, token, leaseSeconds],
    )).rows;
  });
}

