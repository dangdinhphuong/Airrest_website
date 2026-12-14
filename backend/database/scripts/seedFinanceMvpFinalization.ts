import { createHash } from 'node:crypto';
import { env } from '../../config/env';
import { hashPassword } from '../../lib/password';
import { runMigrations } from '../migrate';
import { closeDb, connectDb, db, json } from '../pg';

const IDS = {
  legalEntity: '00000000-0000-4000-8000-000000009001',
  payer: '00000000-0000-4000-8000-000000009002',
  station: '00000000-0000-4000-8000-000000009003',
  flight: '00000000-0000-4000-8000-000000009004',
  booking: '00000000-0000-4000-8000-000000009005',
  payment: '00000000-0000-4000-8000-000000009006',
  refund: '00000000-0000-4000-8000-000000009007',
  policy: '00000000-0000-4000-8000-000000009008',
  verification: '00000000-0000-4000-8000-000000009009',
  reservation: '00000000-0000-4000-8000-000000009010',
  receivable: '00000000-0000-4000-8000-000000009011',
  payout: '00000000-0000-4000-8000-000000009012',
  payoutLine: '00000000-0000-4000-8000-000000009013',
} as const;

const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function assertSafeTarget() {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
  if (env.NODE_ENV !== 'test' || !local) {
    throw new Error('Finance MVP finalization seed only runs with NODE_ENV=test and local PostgreSQL');
  }
}

async function cleanup() {
  assertSafeTarget();
  await runMigrations();
  await db.query('BEGIN');
  try {
    // Finance core records are intentionally immutable. Cleanup resets only the
    // mutable demo workflow so the fixture can be replayed without weakening
    // production invariants or deleting ledger-adjacent records.
    await db.query(`DELETE FROM finance_hotel_payout_request_history WHERE workflow_id IN
      (SELECT id FROM finance_hotel_payout_request_workflows WHERE legal_entity_id=$1)`, [IDS.legalEntity]);
    await db.query('DELETE FROM finance_hotel_payout_request_workflows WHERE legal_entity_id=$1', [IDS.legalEntity]);
    await db.query(`UPDATE hotel_payouts
      SET status='LOCKED', paid_at=NULL, paid_by=NULL, payment_ref=NULL, updated_at=now()
      WHERE id=$1`, [IDS.payout]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function seed() {
  assertSafeTarget();
  await runMigrations();
  const hotel = (await db.query<{ id: string }>("SELECT id FROM hotels WHERE code='HAN-01' LIMIT 1")).rows[0];
  const roomType = hotel ? (await db.query<{ id: string }>('SELECT id FROM room_types WHERE hotel_id=$1 ORDER BY created_at LIMIT 1', [hotel.id])).rows[0] : undefined;
  const hotelUser = hotel ? (await db.query<{ id: string }>("SELECT id FROM accounts WHERE type='HOTEL' AND hotel_id=$1 ORDER BY created_at LIMIT 1", [hotel.id])).rows[0] : undefined;
  const admin = (await db.query<{ id: string }>("SELECT id FROM accounts WHERE type='ADMIN' ORDER BY created_at LIMIT 1")).rows[0];
  const passenger = (await db.query<{ id: string }>("SELECT id FROM accounts WHERE type='PASSENGER' ORDER BY created_at LIMIT 1")).rows[0];
  if (!hotel || !roomType || !hotelUser || !admin || !passenger) throw new Error('Run base demo seed first. Missing HAN-01 hotel, room type or demo accounts.');

  await db.query('BEGIN');
  try {
    await db.query(`INSERT INTO finance_legal_entities (id,entity_ref,display_name)
      VALUES ($1,'AIRREST-MVP-FINAL','AIRREST MVP Finalization')
      ON CONFLICT (id) DO UPDATE SET display_name=EXCLUDED.display_name,updated_at=now()`, [IDS.legalEntity]);
    const demoPasswordHash = await hashPassword('Demo@2026');
    const hotelOwnerRole = (await db.query<{ id: string }>("SELECT id FROM roles WHERE key='hotel_owner' AND hotel_id IS NULL LIMIT 1")).rows[0];
    const financeRole = (await db.query<{ id: string }>("SELECT id FROM roles WHERE key='FINANCE' AND hotel_id IS NULL LIMIT 1")).rows[0];
    if (!hotelOwnerRole || !financeRole) throw new Error('Missing hotel_owner or FINANCE system role. Run base seed first.');
    await db.query(`INSERT INTO accounts (type,email,password_hash,full_name,status,hotel_id,role_ids)
      VALUES ('HOTEL','finance.hotel@demo.airrest.vn',$1,'Finance Hotel Demo','ACTIVE',$2,$3::uuid[])
      ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash,full_name=EXCLUDED.full_name,status='ACTIVE',hotel_id=EXCLUDED.hotel_id,role_ids=EXCLUDED.role_ids,updated_at=now()`,
      [demoPasswordHash, hotel.id, [hotelOwnerRole.id]]);
    await db.query(`INSERT INTO accounts (type,email,password_hash,full_name,status,admin_role,role_ids)
      VALUES ('ADMIN','finance.admin@demo.airrest.vn',$1,'Finance Admin Demo','ACTIVE','FINANCE',$2::uuid[])
      ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash,full_name=EXCLUDED.full_name,status='ACTIVE',admin_role='FINANCE',role_ids=EXCLUDED.role_ids,updated_at=now()`,
      [demoPasswordHash, [financeRole.id]]);
    await db.query(`INSERT INTO payers (id,code,name,kind,status,contact,shared_room_policy)
      VALUES ($1,'AIRPORT_HAN_DEMO','Sân bay Nội Bài Demo','AIRPORT','ACTIVE',$2::jsonb,'PRIVATE')
      ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name,status='ACTIVE'`, [IDS.payer, json({ synthetic: true, email: 'airport-demo@airrest.local' })]);
    const payerId = (await db.query<{ id: string }>("SELECT id FROM payers WHERE code='AIRPORT_HAN_DEMO'")).rows[0]!.id;
    await db.query(`INSERT INTO payer_stations (id,payer_id,airport_iata,name,active)
      VALUES ($1,$2,'HAN','Nội Bài Demo',true)
      ON CONFLICT (payer_id,airport_iata) DO UPDATE SET name=EXCLUDED.name,active=true`, [IDS.station, payerId]);
    await db.query(`INSERT INTO flights (id,code,airline,origin,dest,sched_dep,new_dep,status,cause,distance_km,sim_scenario,simulated)
      VALUES ($1,'ZZ901','Synthetic Air','HAN','DAD','2026-12-13T02:00:00Z','2026-12-13T08:30:00Z','DELAYED','AIRLINE',628,'approve',false)
      ON CONFLICT (code,flight_date) DO UPDATE SET new_dep=EXCLUDED.new_dep,status='DELAYED',cause='AIRLINE',distance_km=628,simulated=false`, [IDS.flight]);
    const flightId = (await db.query<{ id: string }>("SELECT id FROM flights WHERE code='ZZ901' AND flight_date='2026-12-13'::date")).rows[0]!.id;

    await db.query(`INSERT INTO bookings
      (id,code,status,hotel_id,guest,hotel_snapshot,stay,stay_from,lines,pricing,payment_method,payment_status,paid_vnd,refunded_vnd,shuttle,status_history,flags,simulated)
      VALUES ($1,'FINMVP001','CONFIRMED',$2,$3::jsonb,$4::jsonb,$5::jsonb,'2026-12-13T15:00:00Z',$6::jsonb,$7::jsonb,'VNPAY','PAID',500000,100000,$8::jsonb,$9::jsonb,$10::jsonb,false)
      ON CONFLICT (id) DO UPDATE SET status='CONFIRMED',payment_status='PAID',paid_vnd=500000,refunded_vnd=100000,pricing=EXCLUDED.pricing,updated_at=now()`, [
        IDS.booking,
        hotel.id,
        json({ fullName: 'Nguyễn Demo Finance', phone: '+84900009001', accountId: passenger.id, synthetic: true }),
        json({ id: hotel.id, code: 'HAN-01', name: 'Sao Mai' }),
        json({ type: 'OVERNIGHT', from: '2026-12-13T15:00:00Z', to: '2026-12-14T05:00:00Z', nights: 1 }),
        json([{ roomTypeId: roomType.id, qty: 1, roomVnd: 500000 }]),
        json({ roomVnd: 500000, shuttleVnd: 0, serviceFeeVnd: 0, discountVnd: 200000, subsidyVnd: 200000, customerPayableVnd: 300000, totalVnd: 500000, flightId, payerId }),
        json({ required: false }),
        json([{ status: 'CONFIRMED', at: '2026-12-13T03:00:00Z', by: 'finance-finalization-seed' }]),
        json({ synthetic: true, financeMvpFinalization: true, airportBenefit: { payerId, flightId, requestedVnd: 200000, appliedVnd: 200000 } }),
      ]);
    await db.query(`INSERT INTO payments
      (id,booking_id,hotel_id,method,amount_vnd,status,txn_ref,gateway,callbacks,paid_at)
      VALUES ($1,$2,$3,'VNPAY',500000,'SUCCEEDED','FIN-MVP-DEMO-PAY-001',$4::jsonb,'[]'::jsonb,'2026-12-13T03:05:00Z')
      ON CONFLICT (id) DO UPDATE SET status='SUCCEEDED',amount_vnd=500000,paid_at='2026-12-13T03:05:00Z',updated_at=now()`,
      [IDS.payment, IDS.booking, hotel.id, json({ synthetic: true, provider: 'MANUAL_SANDBOX', txnRef: 'FIN-MVP-DEMO-PAY-001' })]);
    await db.query(`INSERT INTO payment_funds_controls (payment_id,booking_id,hotel_id,source_kind,holder,state,received_vnd,refunded_vnd,metadata)
      VALUES ($1,$2,$3,'AIRREST_COLLECTED','AIRREST','PARTIALLY_REFUNDED',500000,100000,$4::jsonb)
      ON CONFLICT (payment_id) DO UPDATE SET state='PARTIALLY_REFUNDED',received_vnd=500000,refunded_vnd=100000,metadata=EXCLUDED.metadata,updated_at=now()`,
      [IDS.payment, IDS.booking, hotel.id, json({ synthetic: true, fixture: 'AIRREST-FINANCE-MVP-FINALIZATION-001' })]);
    await db.query(`INSERT INTO refunds
      (id,booking_id,hotel_id,payment_id,key,amount_vnd,reason_code,method,status,gateway,due_at,completed_at)
      VALUES ($1,$2,$3,$4,'FIN-MVP-DEMO-REFUND-001',100000,'CUSTOMER_CANCEL_PARTIAL','VNPAY','REFUNDED',$5::jsonb,'2026-12-20T00:00:00Z','2026-12-13T04:00:00Z')
      ON CONFLICT (id) DO UPDATE SET status='REFUNDED',amount_vnd=100000,completed_at='2026-12-13T04:00:00Z',updated_at=now()`,
      [IDS.refund, IDS.booking, hotel.id, IDS.payment, json({ synthetic: true, refundRef: 'FIN-MVP-DEMO-REFUND-001' })]);

    await db.query(`INSERT INTO finance_airport_subsidy_policy_versions
      (id,legal_entity_id,airport_code,policy_code,version_no,status,effective_from,verification_rules,provenance,created_by_actor_ref)
      VALUES ($1,$2,'HAN','AIRPORT_DISRUPTION_SUBSIDY',1,'ACTIVE','2026-01-01T00:00:00Z',$3::jsonb,$4::jsonb,'finance-finalization-seed')
      ON CONFLICT (id) DO UPDATE SET verification_rules=EXCLUDED.verification_rules,provenance=EXCLUDED.provenance`,
      [IDS.policy, IDS.legalEntity, json({ requirePassengerMatch: true, requireFlightDelay: true, synthetic: true }), json({ source: 'AIRREST-FINANCE-MVP-FINALIZATION-001', payerId, flightId })]);
    await db.query(`INSERT INTO finance_passenger_verification_results
      (id,legal_entity_id,policy_version_id,passenger_ref,airport_code,verification_status,verification_method,evidence,provenance,request_key,verified_at)
      VALUES ($1,$2,$3,$4,'HAN','VERIFIED','SYNTHETIC_DEMO_ASSERTION',$5::jsonb,$6::jsonb,'FIN-MVP-VERIFY-001','2026-12-13T02:30:00Z')
      ON CONFLICT (id) DO UPDATE SET verification_status='VERIFIED',evidence=EXCLUDED.evidence,provenance=EXCLUDED.provenance`,
      [IDS.verification, IDS.legalEntity, IDS.policy, passenger.id, json({ bookingId: IDS.booking, flightId, fullName: 'Nguyễn Demo Finance' }), json({ synthetic: true })]);
    await db.query(`INSERT INTO finance_airport_subsidy_reservations
      (id,legal_entity_id,policy_version_id,verification_result_id,passenger_ref,airport_code,reservation_ref,state,provenance)
      VALUES ($1,$2,$3,$4,$5,'HAN','FIN-MVP-SUBSIDY-001','RESERVED',$6::jsonb)
      ON CONFLICT (id) DO UPDATE SET provenance=EXCLUDED.provenance`,
      [IDS.reservation, IDS.legalEntity, IDS.policy, IDS.verification, passenger.id, json({ bookingId: IDS.booking, subsidyMinor: 200000, currency: 'VND', synthetic: true })]);

    const receivablePayload = { bookingId: IDS.booking, payerId, subsidyMinor: 200000 };
    await db.query(`INSERT INTO finance_operational_debts
      (id,legal_entity_id,direction,counterparty_type,counterparty_ref,source_type,source_ref,currency,expected_minor,confirmed_minor,debt_state,collection_status,idempotency_key,payload_hash,metadata)
      VALUES ($1,$2,'RECEIVABLE','AIRPORT',$3,'AIRPORT_SUBSIDY_BOOKING',$4,'VND',200000,200000,'CONFIRMED','OPEN','FIN-MVP-AIRPORT-AR-001',$5,$6::jsonb)
      ON CONFLICT (id) DO UPDATE SET expected_minor=200000,confirmed_minor=200000,debt_state='CONFIRMED',collection_status='OPEN',metadata=EXCLUDED.metadata,updated_at=now()`,
      [IDS.receivable, IDS.legalEntity, payerId, IDS.booking, sha(receivablePayload), json({ ...receivablePayload, synthetic: true })]);

    await db.query(`INSERT INTO hotel_payouts (id,hotel_id,period,status,gross_vnd,commission_vnd,net_vnd,line_count,locked_at,locked_by)
      VALUES ($1,$2,'2026-12','LOCKED',500000,50000,450000,1,'2026-12-13T04:30:00Z',$3)
      ON CONFLICT (id) DO UPDATE SET status='LOCKED',gross_vnd=500000,commission_vnd=50000,net_vnd=450000,line_count=1,locked_at='2026-12-13T04:30:00Z',locked_by=$3,paid_at=NULL,paid_by=NULL,payment_ref=NULL,updated_at=now()`,
      [IDS.payout, hotel.id, admin.id]);
    await db.query(`INSERT INTO hotel_payout_lines (id,payout_id,booking_id,payer_id,group_code,kind,gross_vnd,commission_vnd,net_vnd,memo)
      VALUES ($1,$2,$3,$4,'FIN-MVP-001','ROOM',500000,50000,450000,'Finance MVP finalization demo')
      ON CONFLICT (id) DO UPDATE SET gross_vnd=500000,commission_vnd=50000,net_vnd=450000,memo=EXCLUDED.memo`,
      [IDS.payoutLine, IDS.payout, IDS.booking, payerId]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  const countQueries: Array<[string, string, string]> = [
    ['bookings', 'SELECT count(*)::int n FROM bookings WHERE id=$1', IDS.booking],
    ['payments', 'SELECT count(*)::int n FROM payments WHERE id=$1', IDS.payment],
    ['refunds', 'SELECT count(*)::int n FROM refunds WHERE id=$1', IDS.refund],
    ['policies', 'SELECT count(*)::int n FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id=$1', IDS.legalEntity],
    ['verifications', 'SELECT count(*)::int n FROM finance_passenger_verification_results WHERE legal_entity_id=$1', IDS.legalEntity],
    ['reservations', 'SELECT count(*)::int n FROM finance_airport_subsidy_reservations WHERE legal_entity_id=$1', IDS.legalEntity],
    ['receivables', 'SELECT count(*)::int n FROM finance_operational_debts WHERE legal_entity_id=$1 AND direction=\'RECEIVABLE\'', IDS.legalEntity],
    ['hotelPayouts', 'SELECT count(*)::int n FROM hotel_payouts WHERE id=$1', IDS.payout],
  ];
  const counts = Object.fromEntries(await Promise.all(
    countQueries.map(async ([name, sql, id]) => [name, (await db.query<{ n: number }>(sql, [id])).rows[0]!.n]),
  ));
  return {
    fixture: 'AIRREST-FINANCE-MVP-FINALIZATION-001',
    ids: IDS,
    counts,
    expected: {
      airportReceivableVnd: 200000,
      customerPaymentVnd: 500000,
      refundedVnd: 100000,
      hotelPayoutRequestableVnd: 450000,
      payoutStatus: 'LOCKED',
    },
  };
}

async function main() {
  assertSafeTarget();
  await connectDb();
  try {
    if (process.argv.includes('--cleanup')) {
      await cleanup();
      console.log(JSON.stringify({ cleaned: true, fixture: 'AIRREST-FINANCE-MVP-FINALIZATION-001' }, null, 2));
    } else {
      console.log(JSON.stringify(await seed(), null, 2));
    }
  } finally {
    await closeDb();
  }
}

if (require.main === module) void main().catch((error) => { console.error(error); process.exitCode = 1; });

