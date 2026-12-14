import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import { registerLegalEntity } from '../services/finance/foundation';
import { confirmDebt, createOperationalDebt, getOperationalDebt, payableEligible, recordSettlement, verifyFunding } from '../services/finance/receivablesPayables';
const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
run('AIRREST Finance MVP operational receivables/payables',()=>{
  let a=''; let b=''; const actor={type:'TEST',ref:'finance-mvp'};
  beforeAll(async()=>{ await freshDb(); a=(await registerLegalEntity({entityRef:`ARAP-A-${randomUUID()}`,displayName:'ARAP A',legalName:'ARAP A'})).id; b=(await registerLegalEntity({entityRef:`ARAP-B-${randomUUID()}`,displayName:'ARAP B',legalName:'ARAP B'})).id; });
  afterAll(async()=>closeDb());
  it('tracks expected then confirmed payer receivable with idempotent settlement and audit',async()=>{
    const key=`create-${randomUUID()}`; const c=await createOperationalDebt({legalEntityId:a,direction:'RECEIVABLE',counterpartyType:'PAYER',counterpartyRef:'PAYER-DEMO',sourceType:'PAYER_STATEMENT',sourceRef:'STMT-001',currency:'VND',expectedMinor:1000,idempotencyKey:key,actor});
    expect(c.debt.debtState).toBe('EXPECTED'); expect((await createOperationalDebt({legalEntityId:a,direction:'RECEIVABLE',counterpartyType:'PAYER',counterpartyRef:'PAYER-DEMO',sourceType:'PAYER_STATEMENT',sourceRef:'STMT-001',currency:'VND',expectedMinor:1000,idempotencyKey:key,actor})).duplicate).toBe(true);
    const confirmed=await confirmDebt({legalEntityId:a,debtId:c.debt.id,confirmedMinor:900,idempotencyKey:`confirm-${randomUUID()}`,actor}); expect(confirmed.debt.debtState).toBe('CONFIRMED');
    const sk=`settle-${randomUUID()}`; const partial=await recordSettlement({legalEntityId:a,debtId:c.debt.id,amountMinor:400,idempotencyKey:sk,actor}); expect(partial.debt.collectionStatus).toBe('PARTIAL');
    expect((await recordSettlement({legalEntityId:a,debtId:c.debt.id,amountMinor:400,idempotencyKey:sk,actor})).duplicate).toBe(true);
    expect((await db.query<{n:number}>('SELECT count(*)::int n FROM finance_audit_events WHERE legal_entity_id=$1 AND entity_id=$2',[a,c.debt.id])).rows[0]!.n).toBe(3);
  });
  it('blocks hotel direct collection from becoming AIRREST payable unless explicitly represented',async()=>{
    await expect(createOperationalDebt({legalEntityId:a,direction:'PAYABLE',counterpartyType:'HOTEL',counterpartyRef:'H1',sourceType:'HOTEL_PAYOUT',sourceRef:'HP-1',currency:'VND',expectedMinor:500,idempotencyKey:`dc-${randomUUID()}`,directCollection:true,actor})).rejects.toMatchObject({code:'DIRECT_COLLECTION_NO_LIABILITY'});
  });
  it('requires verified funding before hotel payable settlement',async()=>{
    const c=await createOperationalDebt({legalEntityId:a,direction:'PAYABLE',counterpartyType:'HOTEL',counterpartyRef:'H2',sourceType:'HOTEL_PAYOUT',sourceRef:'HP-2',currency:'VND',expectedMinor:700,idempotencyKey:`p-${randomUUID()}`,actor});
    const d=(await confirmDebt({legalEntityId:a,debtId:c.debt.id,confirmedMinor:700,idempotencyKey:`pc-${randomUUID()}`,actor})).debt;
    expect(payableEligible(d)).toBe(false); await expect(recordSettlement({legalEntityId:a,debtId:d.id,amountMinor:700,idempotencyKey:`ps-${randomUUID()}`,actor})).rejects.toMatchObject({code:'PAYABLE_NOT_FUNDED'});
    const funded=(await verifyFunding({legalEntityId:a,debtId:d.id,amountMinor:700,idempotencyKey:`pf-${randomUUID()}`,actor})).debt; expect(payableEligible(funded)).toBe(true);
    const paid=(await recordSettlement({legalEntityId:a,debtId:d.id,amountMinor:700,idempotencyKey:`ps2-${randomUUID()}`,actor})).debt; expect(paid.collectionStatus).toBe('SETTLED');
  });
  it('isolates legal entities and serializes concurrent settlement',async()=>{
    const c=await createOperationalDebt({legalEntityId:a,direction:'RECEIVABLE',counterpartyType:'AIRPORT',counterpartyRef:'HAN',sourceType:'PAYER_STATEMENT',sourceRef:`AP-${randomUUID()}`,currency:'VND',expectedMinor:1000,idempotencyKey:`a-${randomUUID()}`,actor}); await confirmDebt({legalEntityId:a,debtId:c.debt.id,confirmedMinor:1000,idempotencyKey:`ac-${randomUUID()}`,actor});
    expect(await getOperationalDebt(b,c.debt.id)).toBeUndefined();
    const results=await Promise.allSettled([recordSettlement({legalEntityId:a,debtId:c.debt.id,amountMinor:700,idempotencyKey:`x-${randomUUID()}`,actor}),recordSettlement({legalEntityId:a,debtId:c.debt.id,amountMinor:700,idempotencyKey:`y-${randomUUID()}`,actor})]);
    expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1); expect(results.filter(x=>x.status==='rejected')).toHaveLength(1); expect((await getOperationalDebt(a,c.debt.id))!.settledMinor).toBe(700);
  });
});
