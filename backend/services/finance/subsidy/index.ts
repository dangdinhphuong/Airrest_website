import { z } from 'zod';
import { benefitPassengerSchema, benefitRequestSchema, type BenefitPassenger, type BenefitRequest } from '@airrest/validation';
import { airportByIata } from '../../../data/airports';
import { db, json, withTransaction, type Db } from '../../../database/pg';
import { AppError } from '../../../lib/errors';
import { legalEntityId } from '../entity';
import { haversineM } from '../../shuttle/route';
import { setFinanceLegalEntityContext } from '../core';

// ---- Luật tính quyền lợi (lưu trong finance_airport_subsidy_policy_versions.award_rules) ----

const vnd = z.number().int().min(0).max(1_000_000_000);
export const awardRulesSchema = z.object({
  // Mỗi tier: delay >= minDelayMinutes VÀ quãng đường >= minDistanceKm thì áp mức người lớn/trẻ em. Chọn tier có mức người lớn cao nhất khớp điều kiện.
  tiers: z.array(z.object({ minDelayMinutes: z.number().int().min(0), minDistanceKm: z.number().int().min(0).default(0), adultVnd: vnd, childVnd: vnd, infantVnd: vnd.default(0) })).min(1).max(20),
  // Phân loại theo tuổi do chính sách quy định: tuổi <= infantMaxAge là em bé, <= childMaxAge là trẻ em, còn lại người lớn. Nhóm không được hưởng thì hành khách đó bị từ chối (NOT_ELIGIBLE).
  ageRules: z.object({ infantMaxAge: z.number().int().min(0).max(5).default(1), childMaxAge: z.number().int().min(1).max(17).default(11) }).default({}),
  childEligible: z.boolean().default(true),
  infantEligible: z.boolean().default(false),
  allowCancelled: z.boolean().default(true), // chuyến HỦY được coi là đạt mọi ngưỡng delay
  bookingCapVnd: vnd.nullable().default(null), // trần quyền lợi mỗi booking (null = không trần)
  budgetVnd: vnd.nullable().default(null), // ngân sách cả phiên bản chính sách (null = không giới hạn)
  waiveServiceFee: z.boolean().default(true), // booking có subsidy không thu phí dịch vụ của khách (giống đơn PAYER). CHỜ OWNER XÁC NHẬN.
}).strict().refine((r) => r.ageRules.infantMaxAge < r.ageRules.childMaxAge, { message: 'infantMaxAge phải nhỏ hơn childMaxAge', path: ['ageRules'] });
export type AwardRules = z.infer<typeof awardRulesSchema>;

export type BenefitReason = 'FLIGHT_NOT_FOUND' | 'NO_POLICY' | 'NOT_DISRUPTED' | 'BELOW_THRESHOLD' | 'BUDGET_EXHAUSTED';

export interface BenefitInfo {
  eligible: boolean;
  reason?: BenefitReason;
  flight?: { code: string; date: string; status: string; origin: string; dest?: string; delayMinutes: number | null; distanceKm: number | null };
  policy?: { id: string; versionNo: number; airportCode: string };
  award?: { adultVnd: number; childVnd: number; infantVnd: number; childEligible: boolean; infantEligible: boolean; ageRules: { infantMaxAge: number; childMaxAge: number } };
  bookingCapVnd?: number | null;
  budgetRemainingVnd?: number | null;
}

export interface FlightRef { code: string; date: string }

interface FlightRow { id: string; code: string; status: 'ONTIME' | 'DELAYED' | 'CANCELLED'; origin: string; dest?: string; schedDep: Date; newDep?: Date; distanceKm?: number; flightDate: string }
interface PolicyRow { id: string; legalEntityId: string; versionNo: number; airportCode: string; awardRules: unknown }

const MAX_MIN = Number.MAX_SAFE_INTEGER;

export type PolicyPaxType = 'ADULT' | 'CHILD' | 'INFANT';
export const classifyAge = (age: number, rules: AwardRules): PolicyPaxType => (age <= rules.ageRules.infantMaxAge ? 'INFANT' : age <= rules.ageRules.childMaxAge ? 'CHILD' : 'ADULT');

export const normName = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

export function delayMinutesOf(f: Pick<FlightRow, 'status' | 'schedDep' | 'newDep'>, allowCancelled: boolean): number | null {
  if (f.status === 'CANCELLED') return allowCancelled ? MAX_MIN : null;
  if (f.status === 'DELAYED' && f.newDep) return Math.max(0, Math.round((f.newDep.getTime() - f.schedDep.getTime()) / 60_000));
  return null;
}

export function pickTier(rules: AwardRules, delayMinutes: number | null, distanceKm: number | null) {
  if (delayMinutes === null) return undefined;
  return rules.tiers
    .filter((t) => delayMinutes >= t.minDelayMinutes && (t.minDistanceKm === 0 || (distanceKm ?? 0) >= t.minDistanceKm))
    .sort((a, b) => b.adultVnd - a.adultVnd || b.minDelayMinutes - a.minDelayMinutes)[0];
}

function distanceOf(f: FlightRow): number | null {
  if (f.distanceKm) return f.distanceKm;
  const a = airportByIata(f.origin);
  const b = f.dest ? airportByIata(f.dest) : undefined;
  return a && b ? Math.round(haversineM([a.lat, a.lng], [b.lat, b.lng]) / 1000) : null;
}

// ---- Phân bổ subsidy: min(quyền lợi, trần booking, tiền phòng, ngân sách còn lại), chia xuống từng đêm của từng dòng phòng ----

export interface NightLine { lineNo: number; nightNo: number; grossVnd: number }

/** Chia `total` theo tỷ lệ gross, tổng đúng bằng `total`, mỗi phần <= gross của nó (largest remainder, ổn định theo thứ tự dòng). Yêu cầu total <= tổng gross. */
export function allocateProportional(lines: NightLine[], total: number): Array<NightLine & { subsidyVnd: number }> {
  const gross = lines.reduce((s, l) => s + l.grossVnd, 0);
  if (total < 0 || total > gross) throw new Error('allocate: total out of range');
  if (gross === 0) return lines.map((l) => ({ ...l, subsidyVnd: 0 }));
  const T = BigInt(total), G = BigInt(gross);
  const parts = lines.map((l, i) => { const num = T * BigInt(l.grossVnd); return { i, base: Number(num / G), rem: num % G }; });
  let left = total - parts.reduce((s, p) => s + p.base, 0);
  for (const p of [...parts].sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1))) {
    if (left <= 0) break;
    if (p.base < lines[p.i]!.grossVnd) { p.base += 1; left -= 1; }
  }
  return lines.map((l, i) => ({ ...l, subsidyVnd: parts[i]!.base }));
}

export function computeSubsidyAmount(input: { awardTotal: number; roomEligible: number; bookingCap: number | null; budgetRemaining: number | null }): number {
  return Math.max(0, Math.min(input.awardTotal, input.roomEligible, input.bookingCap ?? Infinity, input.budgetRemaining ?? Infinity));
}

export type LimitReason = 'ROOM_AMOUNT' | 'BOOKING_CAP' | 'BUDGET';
/** Vì sao subsidy thực tế thấp hơn tổng quyền lợi (null = không bị giảm). Ưu tiên báo ngân sách > trần booking > tiền phòng. */
export function limitReason(input: { awardTotal: number; roomEligible: number; bookingCap: number | null; budgetRemaining: number | null }): LimitReason | null {
  const used = computeSubsidyAmount(input);
  if (used >= input.awardTotal) return null;
  if (input.budgetRemaining !== null && used === input.budgetRemaining) return 'BUDGET';
  if (input.bookingCap !== null && used === input.bookingCap) return 'BOOKING_CAP';
  return 'ROOM_AMOUNT';
}

// ---- Hành khách và xác minh với dữ liệu sân bay (delay_flight_pax) ----

export { benefitPassengerSchema, benefitRequestSchema, type BenefitPassenger, type BenefitRequest };

export type PassengerFailure = 'NOT_FOUND' | 'MISMATCH' | 'ALREADY_USED' | 'COVERED_BY_PAYER' | 'CLAIMED' | 'NOT_ELIGIBLE' | 'DUPLICATE_IN_REQUEST';
export interface PassengerResult {
  index: number;
  type: 'ADULT' | 'CHILD';
  policyType?: PolicyPaxType; // loại theo chính sách (em bé/trẻ em/người lớn) sau khi đối chiếu tuổi
  fullName: string;
  ok: boolean;
  reason?: PassengerFailure;
  invalidFields: string[]; // chỉ TÊN trường sai, không bao giờ trả giá trị gốc của sân bay
  paxId?: string; // nội bộ, không trả ra API công khai
  payerId?: string;
  awardVnd?: number;
}

interface PaxRow { id: string; pnr: string; payerId: string; fullName: string; age: number; category: 'INFANT' | 'CHILD' | 'ADULT'; gender?: 'MALE' | 'FEMALE'; citizenId?: string }

export async function verifyPassengers(q: Db, flightId: string, flightCode: string, passengers: BenefitPassenger[], rules: AwardRules, tier: { adultVnd: number; childVnd: number; infantVnd: number }): Promise<PassengerResult[]> {
  const rows = (await q.query<PaxRow>('SELECT id, pnr, payer_id, full_name, age, category, gender, citizen_id FROM delay_flight_pax WHERE flight_id = $1', [flightId])).rows;
  const ids = rows.map((r) => r.id);
  const used = new Set((await q.query<{ paxId: string }>('SELECT pax_id FROM booking_subsidy_passengers WHERE active AND pax_id = ANY($1::uuid[])', [ids])).rows.map((r) => r.paxId));
  // Hành khách đã nằm trong đơn phòng do đơn vị chi trả đặt (luồng PAYER delay) thì không được hưởng thêm subsidy: tránh hai nguồn cùng tài trợ một người.
  const covered = new Set((await q.query<{ id: string }>(
    `SELECT p.id FROM delay_flight_pax p JOIN delay_groups g ON g.id = p.group_id JOIN delay_batches b ON b.id = g.batch_id
      WHERE p.id = ANY($1::uuid[]) AND g.status IN ('PENDING','OFFERED','CONFIRMED') AND b.status <> 'CANCELLED'`, [ids])).rows.map((r) => r.id));
  // Tiền giảm giá chính là tiền bồi thường: mã đặt chỗ đã nhờ Airrest đòi bồi thường (chưa bị từ chối) thì không trừ thêm vào tiền phòng.
  const claimed = new Set((await q.query<{ pnr: string }>(
    "SELECT pnr FROM airline_claims WHERE flight_id = $1 AND status <> 'REJECTED' AND 'COMPENSATION' = ANY(requests)", [flightId])).rows.map((r) => r.pnr));
  const taken = new Set<string>();
  return passengers.map((p, index): PassengerResult => {
    const base = { index, type: p.type, fullName: p.fullName, invalidFields: [] as string[] };
    const cands = rows.filter((r) => normName(r.fullName) === normName(p.fullName));
    if (!cands.length) return { ...base, ok: false, reason: 'NOT_FOUND', invalidFields: ['fullName'] };
    const mism = (r: PaxRow) => {
      const f: string[] = [];
      if (r.age !== p.age) f.push('age');
      if (p.gender && r.gender !== p.gender) f.push('gender');
      if (p.type === 'ADULT') {
        if (!r.citizenId || r.citizenId !== p.citizenId) f.push('citizenId');
        if (p.flightCode && p.flightCode !== flightCode) f.push('flightCode');
      }
      if ((classifyAge(r.age, rules) === 'ADULT') !== (p.type === 'ADULT')) f.push('type'); // loại khai báo phải khớp độ tuổi theo chính sách
      return f;
    };
    const scored = cands.map((r) => ({ r, f: mism(r) })).sort((a, b) => a.f.length - b.f.length);
    const exact = scored.filter((s) => !s.f.length);
    if (!exact.length) return { ...base, ok: false, reason: 'MISMATCH', invalidFields: scored[0]!.f };
    const free = exact.find((s) => !taken.has(s.r.id) && !used.has(s.r.id) && !covered.has(s.r.id) && !claimed.has(s.r.pnr.toUpperCase()));
    if (!free) {
      const reason: PassengerFailure = exact.every((s) => taken.has(s.r.id)) ? 'DUPLICATE_IN_REQUEST' : exact.some((s) => covered.has(s.r.id)) ? 'COVERED_BY_PAYER' : exact.some((s) => claimed.has(s.r.pnr.toUpperCase())) ? 'CLAIMED' : 'ALREADY_USED';
      return { ...base, ok: false, reason, invalidFields: ['benefit'] };
    }
    const policyType = classifyAge(free.r.age, rules);
    if ((policyType === 'INFANT' && !rules.infantEligible) || (policyType === 'CHILD' && !rules.childEligible)) return { ...base, policyType, ok: false, reason: 'NOT_ELIGIBLE', invalidFields: ['type'] };
    taken.add(free.r.id);
    return { ...base, policyType, ok: true, paxId: free.r.id, payerId: free.r.payerId, awardVnd: policyType === 'ADULT' ? tier.adultVnd : policyType === 'CHILD' ? tier.childVnd : tier.infantVnd };
  });
}

// ---- Truy vấn chuyến / chính sách / ngân sách ----

// Bảng finance_* bật RLS theo legal entity (set_config cục bộ theo transaction): trên pool phải mở transaction riêng để cấu hình còn hiệu lực cho câu truy vấn kế tiếp.
async function scoped<T>(q: Db, entityId: string, fn: (q: Db) => Promise<T>): Promise<T> {
  if (q !== db) { await setFinanceLegalEntityContext(q, entityId); return fn(q); }
  return withTransaction(async (tx) => { await setFinanceLegalEntityContext(tx, entityId); return fn(tx); });
}

async function loadFlight(q: Db, ref: FlightRef): Promise<FlightRow | undefined> {
  return (await q.query<FlightRow>(
    `SELECT id, code, status, origin, dest, sched_dep, new_dep, distance_km, to_char(flight_date,'YYYY-MM-DD') AS flight_date FROM flights WHERE code = $1 AND flight_date = $2::date`,
    [ref.code, ref.date],
  )).rows[0];
}

const loadPolicy = (q: Db, entityId: string, airport: string, at: Date, lock: boolean): Promise<PolicyRow | undefined> => scoped(q, entityId, async (c) => {
  return (await c.query<PolicyRow>(
    `SELECT id, legal_entity_id, version_no, airport_code, award_rules FROM finance_airport_subsidy_policy_versions
      WHERE legal_entity_id = $1 AND airport_code = $2 AND status = 'ACTIVE' AND award_rules <> '{}'::jsonb AND effective_from <= $3 AND (effective_to IS NULL OR $3 < effective_to)
      ORDER BY effective_from DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`,
    [entityId, airport, at],
  )).rows[0];
});

const usedBudget = async (q: Db, policyId: string) =>
  Number((await q.query<{ s: number }>(`SELECT COALESCE(SUM(subsidy_used_vnd),0) AS s FROM booking_subsidies WHERE policy_version_id = $1 AND status <> 'RELEASED'`, [policyId])).rows[0]!.s);

/** Quyền lợi theo chuyến bay (công khai, dùng cho modal): dựa trên trạng thái chuyến, thời gian delay, khoảng cách và chính sách sân bay đi. */
export async function getBenefit(ref: FlightRef, q: Db = db, now = new Date()): Promise<BenefitInfo & { _rules?: AwardRules; _flight?: FlightRow; _policyRow?: PolicyRow }> {
  const flight = await loadFlight(q, ref);
  if (!flight) return { eligible: false, reason: 'FLIGHT_NOT_FOUND' };
  const entityId = await legalEntityId();
  const policy = await loadPolicy(q, entityId, flight.origin, now, false);
  const distanceKm = distanceOf(flight);
  const f = { code: flight.code, date: flight.flightDate, status: flight.status, origin: flight.origin, ...(flight.dest && { dest: flight.dest }), delayMinutes: null as number | null, distanceKm };
  if (!policy) return { eligible: false, reason: 'NO_POLICY', flight: f };
  const rules = awardRulesSchema.parse(policy.awardRules);
  const delay = delayMinutesOf(flight, rules.allowCancelled);
  f.delayMinutes = delay === MAX_MIN ? null : delay;
  const pol = { id: policy.id, versionNo: policy.versionNo, airportCode: policy.airportCode };
  if (delay === null) return { eligible: false, reason: 'NOT_DISRUPTED', flight: f, policy: pol };
  const tier = pickTier(rules, delay, distanceKm);
  if (!tier) return { eligible: false, reason: 'BELOW_THRESHOLD', flight: f, policy: pol };
  const budgetRemaining = rules.budgetVnd === null ? null : Math.max(0, rules.budgetVnd - (await usedBudget(q, policy.id)));
  const info: BenefitInfo = { eligible: budgetRemaining !== 0, ...(budgetRemaining === 0 && { reason: 'BUDGET_EXHAUSTED' as const }), flight: f, policy: pol, award: { adultVnd: tier.adultVnd, childVnd: tier.childVnd, infantVnd: tier.infantVnd, childEligible: rules.childEligible, infantEligible: rules.infantEligible, ageRules: rules.ageRules }, bookingCapVnd: rules.bookingCapVnd, budgetRemainingVnd: budgetRemaining };
  return { ...info, _rules: rules, _flight: flight, _policyRow: policy };
}

export interface SubsidyPlan {
  ok: boolean;
  benefit: BenefitInfo;
  passengers: PassengerResult[];
  awardTotalVnd: number;
  roomEligibleVnd: number;
  subsidyUsedVnd: number;
  customerRoomPayableVnd: number;
  limitedBy: LimitReason | null; // vì sao subsidy thực tế < tổng quyền lợi (hiển thị cho khách TRƯỚC khi xác nhận)
  waiveServiceFee: boolean;
  nights: Array<NightLine & { subsidyVnd: number }>;
  flightId?: string;
  policyVersionId?: string;
  legalEntityId?: string;
  rules?: AwardRules;
  delayMinutes?: number | null;
  distanceKm?: number | null;
}

const publicBenefit = ({ _rules, _flight, _policyRow, ...b }: Awaited<ReturnType<typeof getBenefit>>): BenefitInfo => b;

/**
 * Lập kế hoạch subsidy cho một đơn. Tất cả hành khách phải khớp dữ liệu sân bay (all-or-nothing); có người sai => subsidy = 0 và chỉ rõ người/trường sai.
 * `lock` = true (trong transaction tạo đơn): khóa dòng chính sách + hành khách để chống dùng trùng và vượt ngân sách khi đặt đồng thời.
 */
export async function planSubsidy(q: Db, req: BenefitRequest, nightLines: NightLine[], opts: { lock?: boolean } = {}): Promise<SubsidyPlan> {
  const roomEligible = nightLines.reduce((s, l) => s + l.grossVnd, 0);
  const empty = (benefit: BenefitInfo, passengers: PassengerResult[] = []): SubsidyPlan => ({ ok: false, benefit, passengers, awardTotalVnd: 0, roomEligibleVnd: roomEligible, subsidyUsedVnd: 0, customerRoomPayableVnd: roomEligible, limitedBy: null, waiveServiceFee: false, nights: nightLines.map((l) => ({ ...l, subsidyVnd: 0 })) });
  const flight = await loadFlight(q, { code: req.flightCode, date: req.flightDate });
  if (!flight) return empty({ eligible: false, reason: 'FLIGHT_NOT_FOUND' });
  const entityId = await legalEntityId();
  if (opts.lock) await loadPolicy(q, entityId, flight.origin, new Date(), true); // khóa dòng chính sách trước khi đọc ngân sách còn lại
  const b = await getBenefit({ code: req.flightCode, date: req.flightDate }, q);
  const benefit = publicBenefit(b);
  if (!b.eligible || !b._rules || !b._flight || !b._policyRow || !benefit.award) return empty(benefit);
  if (opts.lock) await q.query('SELECT id FROM delay_flight_pax WHERE flight_id = $1 ORDER BY id FOR UPDATE', [flight.id]);
  const passengers = await verifyPassengers(q, flight.id, flight.code, req.passengers, b._rules, benefit.award);
  if (passengers.some((p) => !p.ok)) return empty(benefit, passengers); // một người sai => không áp dụng cho cả đơn
  const awardTotal = passengers.reduce((s, p) => s + (p.awardVnd ?? 0), 0);
  const lim = { awardTotal, roomEligible, bookingCap: b._rules.bookingCapVnd, budgetRemaining: benefit.budgetRemainingVnd ?? null };
  const used = computeSubsidyAmount(lim);
  const nights = allocateProportional(nightLines, used);
  return {
    ok: true, benefit, passengers, awardTotalVnd: awardTotal, roomEligibleVnd: roomEligible, subsidyUsedVnd: used, customerRoomPayableVnd: roomEligible - used, limitedBy: limitReason(lim),
    waiveServiceFee: b._rules.waiveServiceFee && used > 0, nights, flightId: flight.id, policyVersionId: b._policyRow.id, legalEntityId: entityId, rules: b._rules,
    delayMinutes: benefit.flight?.delayMinutes ?? null, distanceKm: benefit.flight?.distanceKm ?? null,
  };
}

/** Phần trả ra API công khai: bỏ định danh nội bộ (paxId/payerId). */
export const publicPlan = (p: SubsidyPlan) => ({
  ok: p.ok, benefit: p.benefit, awardTotalVnd: p.awardTotalVnd, subsidyUsedVnd: p.subsidyUsedVnd, roomEligibleVnd: p.roomEligibleVnd, customerRoomPayableVnd: p.customerRoomPayableVnd, limitedBy: p.limitedBy,
  passengers: p.passengers.map(({ paxId: _a, payerId: _b, ...r }) => r),
});

/** Ghi snapshot + giữ quyền lợi (RESERVED) trong CÙNG transaction với booking. Gọi sau khi INSERT bookings. */
export async function commitBookingSubsidy(tx: Db, bookingId: string, plan: SubsidyPlan): Promise<void> {
  if (!plan.ok || plan.subsidyUsedVnd <= 0 || !plan.flightId || !plan.policyVersionId || !plan.legalEntityId || !plan.rules) return;
  await setFinanceLegalEntityContext(tx, plan.legalEntityId);
  const sub = (await tx.query<{ id: string }>(
    `INSERT INTO booking_subsidies (booking_id, legal_entity_id, policy_version_id, flight_id, delay_minutes, distance_km, award_total_vnd, room_eligible_vnd, subsidy_used_vnd, customer_payable_vnd, rules_snapshot)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb) RETURNING id`,
    [bookingId, plan.legalEntityId, plan.policyVersionId, plan.flightId, plan.delayMinutes ?? null, plan.distanceKm ?? null, plan.awardTotalVnd, plan.roomEligibleVnd, plan.subsidyUsedVnd, plan.customerRoomPayableVnd, json(plan.rules)],
  )).rows[0]!;
  const airport = plan.benefit.policy!.airportCode;
  for (const p of plan.passengers) {
    const ver = (await tx.query<{ id: string }>(
      `INSERT INTO finance_passenger_verification_results (legal_entity_id, policy_version_id, passenger_ref, airport_code, verification_status, verification_method, evidence, provenance, request_key, verified_at)
       VALUES ($1,$2,$3,$4,'VERIFIED','AIRPORT_MANIFEST_MATCH',$5::jsonb,$6::jsonb,$7,now()) RETURNING id`,
      [plan.legalEntityId, plan.policyVersionId, `pax:${p.paxId}`, airport, json({ bookingId, passengerType: p.type }),
        json({ source_system: 'AIRPORT_MANIFEST', source_dataset_or_feed: 'delay_flight_pax', source_record_reference: p.paxId, verification_rule_version: 'manifest-match-v1', matched_field_mask: p.type === 'ADULT' ? ['fullName', 'age', 'gender', 'citizenId', 'flightCode'] : ['fullName', 'age', 'gender'] }),
        `booking:${bookingId}:pax:${p.paxId}`],
    )).rows[0]!;
    const res = (await tx.query<{ id: string }>(
      `INSERT INTO finance_airport_subsidy_reservations (legal_entity_id, policy_version_id, verification_result_id, passenger_ref, airport_code, reservation_ref, provenance)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id`,
      [plan.legalEntityId, plan.policyVersionId, ver.id, `pax:${p.paxId}`, airport, `booking:${bookingId}:pax:${p.paxId}`, json({ bookingId })],
    )).rows[0]!;
    await tx.query(`UPDATE finance_airport_subsidy_reservations SET state = 'RESERVED' WHERE id = $1`, [res.id]);
    try {
      await tx.query(
        `INSERT INTO booking_subsidy_passengers (booking_subsidy_id, pax_id, payer_id, passenger_type, award_vnd, verification_result_id, reservation_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [sub.id, p.paxId, p.payerId, p.policyType ?? p.type, p.awardVnd ?? 0, ver.id, res.id],
      );
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new AppError(409, 'SUBSIDY_ALREADY_USED', 'Ưu đãi của hành khách này vừa được dùng cho đơn khác');
      throw e;
    }
  }
  for (const n of plan.nights) {
    await tx.query(`INSERT INTO booking_subsidy_lines (booking_subsidy_id, line_no, night_no, gross_vnd, subsidy_vnd) VALUES ($1,$2,$3,$4,$5)`, [sub.id, n.lineNo, n.nightNo, n.grossVnd, n.subsidyVnd]);
  }
}

/** Dùng cho UI/đối soát: snapshot subsidy của một booking (chỉ đọc). */
export async function getBookingSubsidy(bookingId: string, q: Db = db) {
  const s = (await q.query(`SELECT id, status, award_total_vnd, room_eligible_vnd, subsidy_used_vnd, customer_payable_vnd, delay_minutes, distance_km, policy_version_id FROM booking_subsidies WHERE booking_id = $1`, [bookingId])).rows[0];
  if (!s) return undefined;
  const lines = (await q.query(`SELECT line_no, night_no, gross_vnd, subsidy_vnd FROM booking_subsidy_lines WHERE booking_subsidy_id = $1 ORDER BY line_no, night_no`, [s.id])).rows;
  const pax = (await q.query(`SELECT passenger_type, award_vnd, payer_id, active FROM booking_subsidy_passengers WHERE booking_subsidy_id = $1 ORDER BY created_at`, [s.id])).rows;
  return { ...s, lines, passengers: pax };
}

// ---- Quản trị chính sách (Admin/Payer) ----

export async function upsertPolicyDraft(input: { airportCode: string; policyCode: string; effectiveFrom: Date; effectiveTo?: Date; awardRules: unknown; actorRef: string; activate?: boolean; provenance?: Record<string, unknown> }) {
  const rules = awardRulesSchema.parse(input.awardRules);
  const entityId = await legalEntityId();
  const airport = input.airportCode.trim().toUpperCase();
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const v = Number((await tx.query<{ v: number }>(`SELECT COALESCE(MAX(version_no),0)+1 AS v FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id=$1 AND airport_code=$2 AND policy_code=$3`, [entityId, airport, input.policyCode])).rows[0]!.v);
    if (input.activate) {
      // Mỗi sân bay chỉ MỘT chính sách ACTIVE (mọi policy_code): bản cũ chuyển RETIRED; effective_to luôn > effective_from (kích hoạt trong cùng ngày vẫn hợp lệ).
      await tx.query(`UPDATE finance_airport_subsidy_policy_versions SET status='RETIRED', effective_to = GREATEST(COALESCE(effective_to, $2::timestamptz), effective_from + interval '1 second') WHERE legal_entity_id=$1 AND airport_code=$3 AND status='ACTIVE'`, [entityId, input.effectiveFrom, airport]);
    }
    return (await tx.query<{ id: string; versionNo: number }>(
      `INSERT INTO finance_airport_subsidy_policy_versions (legal_entity_id, airport_code, policy_code, version_no, status, effective_from, effective_to, award_rules, provenance, created_by_actor_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10) RETURNING id, version_no`,
      [entityId, airport, input.policyCode, v, input.activate ? 'ACTIVE' : 'DRAFT', input.effectiveFrom, input.effectiveTo ?? null, json(rules), json({ source: 'ADMIN_UI', ...(input.provenance ?? {}) }), input.actorRef],
    )).rows[0]!;
  });
}

export async function listPolicies(airports?: string[]) {
  const entityId = await legalEntityId();
  return scoped(db, entityId, async (c) => (await c.query(`SELECT id, airport_code, policy_code, version_no, status, effective_from, effective_to, award_rules, created_at FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id=$1 AND ($2::text[] IS NULL OR airport_code = ANY($2::text[])) ORDER BY airport_code, policy_code, version_no DESC`, [entityId, airports ?? null])).rows);
}
