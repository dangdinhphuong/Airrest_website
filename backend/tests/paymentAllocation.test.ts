import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import {
  allocatePayment,
  claimUnmatchedCash,
  createAllocationBucket,
  createCashTransaction,
  PaymentAllocationError,
} from '../services/finance/allocation';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const financeTables = `finance_unmatched_cash_queue, finance_payment_allocations, finance_allocation_buckets,
  finance_cash_transactions, finance_outbox, finance_audit_events, finance_journal_lines, finance_journals,
  finance_events, finance_periods, finance_legal_entities`;

async function setupEntity() {
  const entityId = randomUUID();
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [entityId, `FIS02-${entityId}`, 'FIS-02 synthetic entity']);
  return entityId;
}

async function cash(entityId: string, key: string, amountMinor: number) {
  return createCashTransaction({
    legalEntityId: entityId,
    flowDirection: 'INCOMING',
    sourceType: 'SYNTHETIC_INCOMING',
    sourceRef: `SRC-${key}`,
    externalReference: `EXT-${key}`,
    currency: 'VND',
    amountMinor,
    occurredAt: new Date('2026-12-01T00:00:00Z'),
    idempotencyKey: key,
    metadata: { synthetic: true },
  });
}

async function bucket(entityId: string, key: string, capacityMinor?: number) {
  return createAllocationBucket({
    legalEntityId: entityId,
    bucketRef: `BUCKET-${key}`,
    bucketKind: 'RESERVATION',
    currency: 'VND',
    capacityMinor,
    idempotencyKey: `bucket-${key}`,
    metadata: { synthetic: true },
  });
}

run('FIS-02 Payment Allocation Infrastructure', () => {
  beforeAll(async () => freshDb());
  beforeEach(async () => db.query(`TRUNCATE TABLE ${financeTables} RESTART IDENTITY CASCADE`));
  afterAll(async () => closeDb());

  it('creates a source-neutral synthetic cash transaction idempotently', async () => {
    const entityId = await setupEntity();
    const first = await cash(entityId, 'cash-idem', 201_000);
    const replay = await cash(entityId, 'cash-idem', 201_000);
    expect(first.duplicate).toBe(false);
    expect(replay).toEqual({ id: first.id, duplicate: true });
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_cash_transactions')).rows[0]!.n).toBe(1);
  });

  it('rejects conflicting cash transaction reuse of an idempotency key', async () => {
    const entityId = await setupEntity();
    await cash(entityId, 'cash-conflict', 100_000);
    await expect(cash(entityId, 'cash-conflict', 100_001)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('supports exact allocation with no unmatched remainder', async () => {
    const entityId = await setupEntity();
    const tx = await cash(entityId, 'exact', 200_000);
    const b = await bucket(entityId, 'exact', 200_000);
    const result = await allocatePayment(entityId, tx.id, [{ bucketId: b.id, amountMinor: 200_000, idempotencyKey: 'alloc-exact' }]);
    expect(result).toMatchObject({ allocatedMinor: 200_000, unmatchedMinor: 0, classification: 'EXACT' });
    const queue = (await db.query<{ status: string; unmatchedMinor: number }>('SELECT status, unmatched_minor FROM finance_unmatched_cash_queue WHERE cash_transaction_id=$1', [tx.id])).rows[0]!;
    expect(queue).toEqual({ status: 'RESOLVED', unmatchedMinor: 0 });
  });

  it('supports partial allocation and keeps the remainder in unmatched queue', async () => {
    const entityId = await setupEntity();
    const tx = await cash(entityId, 'partial', 200_000);
    const b = await bucket(entityId, 'partial', 150_000);
    const result = await allocatePayment(entityId, tx.id, [{ bucketId: b.id, amountMinor: 150_000, idempotencyKey: 'alloc-partial' }]);
    expect(result).toMatchObject({ allocatedMinor: 150_000, unmatchedMinor: 50_000, classification: 'PARTIAL' });
    expect((await db.query<{ n: number }>("SELECT unmatched_minor AS n FROM finance_unmatched_cash_queue WHERE status='OPEN' AND cash_transaction_id=$1", [tx.id])).rows[0]!.n).toBe(50_000);
  });

  it('represents overfunding relative to a reservation capacity as allocated capacity plus unmatched remainder', async () => {
    const entityId = await setupEntity();
    const tx = await cash(entityId, 'over', 250_000);
    const b = await bucket(entityId, 'over', 200_000);
    const result = await allocatePayment(entityId, tx.id, [{ bucketId: b.id, amountMinor: 200_000, idempotencyKey: 'alloc-over' }]);
    expect(result).toMatchObject({ allocatedMinor: 200_000, unmatchedMinor: 50_000, classification: 'PARTIAL' });
  });

  it('supports fully unmatched cash and concurrent-safe queue claiming', async () => {
    const entityId = await setupEntity();
    const tx = await cash(entityId, 'unmatched', 77_000);
    expect(await allocatePayment(entityId, tx.id, [])).toMatchObject({ allocatedMinor: 0, unmatchedMinor: 77_000, classification: 'UNMATCHED' });
    const [a, b] = await Promise.all([claimUnmatchedCash(entityId, 1, 30), claimUnmatchedCash(entityId, 1, 30)]);
    expect(a.length + b.length).toBe(1);
  });

  it('makes allocation replay idempotent and rejects changed effects', async () => {
    const entityId = await setupEntity();
    const tx = await cash(entityId, 'alloc-idem', 100_000);
    const b = await bucket(entityId, 'alloc-idem', 100_000);
    const request = { bucketId: b.id, amountMinor: 100_000, idempotencyKey: 'same-allocation', metadata: { fixture: true } };
    const first = await allocatePayment(entityId, tx.id, [request]);
    const replay = await allocatePayment(entityId, tx.id, [request]);
    expect(first.allocationIds).toHaveLength(1);
    expect(replay.duplicateAllocationIds).toEqual(first.allocationIds);
    await expect(allocatePayment(entityId, tx.id, [{ ...request, amountMinor: 99_999 }])).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('serializes concurrent allocations so transaction amount cannot be over-allocated', async () => {
    const entityId = await setupEntity();
    const tx = await cash(entityId, 'race', 100_000);
    const a = await bucket(entityId, 'race-a', 100_000);
    const b = await bucket(entityId, 'race-b', 100_000);
    const settled = await Promise.allSettled([
      allocatePayment(entityId, tx.id, [{ bucketId: a.id, amountMinor: 70_000, idempotencyKey: 'race-a' }]),
      allocatePayment(entityId, tx.id, [{ bucketId: b.id, amountMinor: 70_000, idempotencyKey: 'race-b' }]),
    ]);
    expect(settled.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(settled.filter((x) => x.status === 'rejected')).toHaveLength(1);
    const total = (await db.query<{ n: number }>('SELECT COALESCE(sum(amount_minor),0)::bigint AS n FROM finance_payment_allocations WHERE cash_transaction_id=$1', [tx.id])).rows[0]!.n;
    expect(total).toBe(70_000);
  });

  it('prevents reservation bucket capacity over-allocation under concurrency', async () => {
    const entityId = await setupEntity();
    const txA = await cash(entityId, 'bucket-race-a', 80_000);
    const txB = await cash(entityId, 'bucket-race-b', 80_000);
    const b = await bucket(entityId, 'bucket-race', 100_000);
    const settled = await Promise.allSettled([
      allocatePayment(entityId, txA.id, [{ bucketId: b.id, amountMinor: 80_000, idempotencyKey: 'bucket-race-a' }]),
      allocatePayment(entityId, txB.id, [{ bucketId: b.id, amountMinor: 80_000, idempotencyKey: 'bucket-race-b' }]),
    ]);
    expect(settled.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const total = (await db.query<{ n: number }>('SELECT COALESCE(sum(amount_minor),0)::bigint AS n FROM finance_payment_allocations WHERE bucket_id=$1', [b.id])).rows[0]!.n;
    expect(total).toBe(80_000);
  });

  it('contains no fee, custody, recognition, payout, refund or Direct Collection activation fields', async () => {
    const columns = (await db.query<{ columnName: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema='public' AND table_name IN ('finance_cash_transactions','finance_allocation_buckets','finance_payment_allocations','finance_unmatched_cash_queue')`,
    )).rows.map((r) => r.columnName);
    expect(columns.join(' ')).not.toMatch(/fee|custody|revenue|recognition|payout|refund|direct_collection|liability/i);
  });
});
