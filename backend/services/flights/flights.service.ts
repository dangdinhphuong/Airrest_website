import type { FlightDto } from '@airrest/shared-types';
import type { CreateFlightBody, UpdateFlightBody } from '@airrest/validation';
import { airportByIata } from '../../data/airports';
import { db, withTransaction, type Db } from '../../database/pg';
import type { FlightChangeDoc, FlightDoc } from '../../database/types';
import { AppError, isDuplicateKey } from '../../lib/errors';
import type { AuthContext } from '../../lib/jwt';
import { actorOf, writeAudit } from '../audit';
import { buildSimulatedPassengers, legacySimulatedIdentity, randomPnrFactory } from '../delay/demoPassengers';
import { onFlightTimeChanged } from '../delay/timeChange';
import { getConfig } from '../systemConfig';

export const FLIGHT_COLS = "id, seq, code, airline, origin, dest, sched_dep, to_char(flight_date, 'YYYY-MM-DD') AS flight_date, new_dep, status, cause, cancelled_at, distance_km, simulated, sim_scenario, created_at, updated_at";
const iso = (d: Date | undefined | null): string | null => (d ? new Date(d).toISOString() : null);

/** Ngày hôm nay theo giờ Việt Nam, `YYYY-MM-DD`. */
export const vnToday = (now: Date): string => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

type LastChange = { fromAt: string; toAt: string; at: string } | null;

export function toFlightDto(row: FlightDoc, o: { delayHours: number; lastChange: LastChange; now: Date }): FlightDto {
  const cancelled = row.status === 'CANCELLED';
  const newDep = row.status === 'DELAYED' ? row.newDep : undefined;
  const effective = cancelled ? null : row.status === 'DELAYED' ? iso(newDep) : iso(row.schedDep);
  const delayMinutes = newDep ? Math.round((new Date(newDep).getTime() - new Date(row.schedDep).getTime()) / 60_000) : null;
  return {
    id: row.id, code: row.code, flightDate: row.flightDate, airline: row.airline, origin: row.origin, dest: row.dest ?? null,
    scheduledDepartureAt: iso(row.schedDep)!, newDepartureAt: iso(newDep), effectiveDepartureAt: effective,
    status: row.status, cause: row.cause, cancelledAt: iso(row.cancelledAt), distanceKm: row.distanceKm ?? null,
    delayMinutes, delayedOverThreshold: delayMinutes !== null && delayMinutes > o.delayHours * 60, // BR-FLT-01: chậm > N giờ
    lastChange: o.lastChange, simScenario: row.simScenario, updatedAt: iso(row.updatedAt)!, asOf: o.now.toISOString(), simulated: true,
  };
}

async function lastChangeOf(flightId: string): Promise<LastChange> {
  const c = (
    await db.query<FlightChangeDoc>('SELECT from_dep, to_dep, created_at FROM flight_changes WHERE flight_id = $1 AND from_dep IS NOT NULL AND to_dep IS NOT NULL AND from_dep <> to_dep ORDER BY seq DESC LIMIT 1', [flightId])
  ).rows[0];
  return c ? { fromAt: iso(c.fromDep)!, toAt: iso(c.toDep)!, at: iso(c.createdAt)! } : null;
}

export async function getFlight(code: string, date: string | undefined, now = new Date()): Promise<FlightDto> {
  const day = date ?? vnToday(now);
  let row = (await db.query<FlightDoc>(`SELECT ${FLIGHT_COLS} FROM flights WHERE code = $1 AND flight_date = $2::date`, [code, day])).rows[0];
  let notice: string | null = null;
  if (!row) {
    // Không có đúng ngày: trả chuyến MỚI NHẤT của mã này (kể cả đã bay) kèm thông báo; chỉ 404 khi mã chưa từng tồn tại.
    row = (await db.query<FlightDoc>(`SELECT ${FLIGHT_COLS} FROM flights WHERE code = $1 ORDER BY flight_date DESC LIMIT 1`, [code])).rows[0];
    if (!row) throw new AppError(404, 'FLIGHT_NOT_FOUND', 'Không tìm thấy chuyến bay (dữ liệu mô phỏng)');
    const [y, m, d] = row.flightDate.split('-');
    notice = `Không có chuyến ${code} ngày ${day.split('-').reverse().join('/')}. Đang hiển thị chuyến gần nhất: ngày ${d}/${m}/${y}${row.flightDate < day ? ' (đã qua)' : ''}.`;
  }
  const cfg = await getConfig('flight.thresholds', now);
  const dto = toFlightDto(row, { delayHours: cfg.value.delayHours, lastChange: await lastChangeOf(row.id), now });
  return notice ? { ...dto, notice } : dto;
}

/**
 * Bảng giờ bay công khai theo sân bay/ngày. Sắp xếp theo giờ bay hiệu lực TĂNG dần (bảng giờ bay đọc theo thời gian;
 * khác các danh sách quản trị mới-nhất-lên-đầu), hủy dùng giờ lịch. lastChange lấy bằng MỘT truy vấn cho cả danh sách.
 */
export async function listFlightBoard(q: { airport?: string; code?: string; direction: 'departures' | 'arrivals'; date?: string; status?: string; limit: number }, now = new Date()) {
  // Tìm theo mã mà không truyền ngày = mọi ngày (cả chuyến đã qua); còn lại mặc định hôm nay.
  const allDays = !!q.code && !q.date;
  const date = allDays ? null : (q.date ?? vnToday(now));
  const params: unknown[] = [];
  const where: string[] = [];
  if (date) where.push(`flight_date = $${params.push(date)}::date`);
  if (q.airport) where.push(`${q.direction === 'arrivals' ? 'dest' : 'origin'} = $${params.push(q.airport)}`);
  if (q.status) where.push(`status = $${params.push(q.status)}`);
  if (q.code) where.push(`code LIKE $${params.push(`${q.code}%`)}`); // tiền tố; đã chuẩn hóa chữ+số nên không cần thoát LIKE
  const rows = (await db.query<FlightDoc>(`SELECT ${FLIGHT_COLS} FROM flights WHERE ${where.join(' AND ')} ORDER BY ${allDays ? 'flight_date DESC, ' : ''}CASE WHEN status = 'DELAYED' THEN COALESCE(new_dep, sched_dep) ELSE sched_dep END, code LIMIT ${q.limit + 1}`, params)).rows;
  const page = rows.slice(0, q.limit);
  const changes = new Map<string, LastChange>();
  if (page.length) {
    const cs = (await db.query<FlightChangeDoc>('SELECT DISTINCT ON (flight_id) flight_id, from_dep, to_dep, created_at FROM flight_changes WHERE flight_id = ANY($1::uuid[]) AND from_dep IS NOT NULL AND to_dep IS NOT NULL AND from_dep <> to_dep ORDER BY flight_id, seq DESC', [page.map((r) => r.id)])).rows;
    for (const c of cs) changes.set(c.flightId, { fromAt: iso(c.fromDep)!, toAt: iso(c.toDep)!, at: iso(c.createdAt)! });
  }
  const cfg = await getConfig('flight.thresholds', now);
  return {
    items: page.map((r) => {
      const dto = toFlightDto(r, { delayHours: cfg.value.delayHours, lastChange: changes.get(r.id) ?? null, now });
      return { ...dto, expired: new Date(dto.effectiveDepartureAt ?? dto.scheduledDepartureAt).getTime() < now.getTime() }; // đã qua giờ bay hiệu lực; chỉ ở bảng giờ bay, không đổi DTO chung
    }),
    date, airport: q.airport ?? null, code: q.code ?? null, direction: q.direction, count: page.length, truncated: rows.length > q.limit, simulated: true as const,
  };
}

/** Số chuyến khởi hành / chậm / hủy của từng sân bay đi trong ngày (huy hiệu trên tab). */
export async function flightBoardSummary(date: string | undefined, now = new Date()) {
  const day = date ?? vnToday(now);
  const rows = (await db.query<{ origin: string; total: number; delayed: number; cancelled: number }>(
    "SELECT origin, count(*)::int AS total, count(*) FILTER (WHERE status = 'DELAYED')::int AS delayed, count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled FROM flights WHERE flight_date = $1::date GROUP BY origin ORDER BY origin", [day])).rows;
  return { date: day, items: rows, simulated: true as const };
}

// ---------- Admin ----------

const changeView = (c: FlightChangeDoc) => ({ id: c.id, seq: c.seq, fromAt: iso(c.fromDep), toAt: iso(c.toDep), statusBefore: c.statusBefore, statusAfter: c.statusAfter, reason: c.reason, createdAt: iso(c.createdAt)! });

export async function listFlights(q: { code?: string; date?: string; status?: string; airport?: string; limit: number; cursor?: number }, now = new Date()) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => where.push(sql.replace('?', `$${params.push(v)}`));
  if (q.code) add('code = ?', q.code);
  if (q.date) add('flight_date = ?::date', q.date);
  if (q.status) add('status = ?', q.status);
  if (q.airport) { const n = params.push(q.airport); where.push('(origin = $' + n + ' OR dest = $' + n + ')'); } // sân bay đi hoặc đến
  if (q.cursor !== undefined) add('seq < ?', q.cursor);
  const rows = (await db.query<FlightDoc>(`SELECT ${FLIGHT_COLS} FROM flights ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ${q.limit + 1}`, params)).rows;
  const items = rows.slice(0, q.limit);
  const cfg = await getConfig('flight.thresholds', now);
  return {
    items: await Promise.all(items.map(async (r) => ({ ...toFlightDto(r, { delayHours: cfg.value.delayHours, lastChange: await lastChangeOf(r.id), now }), seq: r.seq }))),
    nextCursor: rows.length > q.limit ? items[items.length - 1]!.seq : null,
  };
}

export async function listFlightChanges(flightId: string, q: { limit: number; cursor?: number }) {
  if (!(await db.query('SELECT 1 FROM flights WHERE id = $1', [flightId])).rows[0]) throw new AppError(404, 'FLIGHT_NOT_FOUND', 'Không tìm thấy chuyến bay');
  const rows = (await db.query<FlightChangeDoc>(`SELECT * FROM flight_changes WHERE flight_id = $1 ${q.cursor !== undefined ? 'AND seq < $2' : ''} ORDER BY seq DESC LIMIT ${q.limit + 1}`, q.cursor !== undefined ? [flightId, q.cursor] : [flightId])).rows;
  const items = rows.slice(0, q.limit);
  return { items: items.map(changeView), nextCursor: rows.length > q.limit ? items[items.length - 1]!.seq : null };
}

export async function updateFlight(auth: AuthContext, id: string, body: UpdateFlightBody, requestId?: string) {
  const out = await withTransaction(async (tx) => {
    const now = new Date();
    const f = (await tx.query<FlightDoc>(`SELECT ${FLIGHT_COLS} FROM flights WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!f) throw new AppError(404, 'FLIGHT_NOT_FOUND', 'Không tìm thấy chuyến bay');
    const newDep = body.newDepartureAt ? new Date(body.newDepartureAt) : null;
    if (body.status === 'DELAYED' && newDep && newDep <= new Date(f.schedDep)) throw new AppError(422, 'FLIGHT_TIME_INVALID', 'Giờ bay mới phải sau giờ dự kiến');
    if (body.status !== 'DELAYED' && newDep) throw new AppError(422, 'FLIGHT_TIME_INVALID', 'Chỉ chuyến CHẬM mới có giờ bay mới');
    const cause = body.cause ?? f.cause;
    const target = body.status === 'DELAYED' ? newDep : null;
    const effective = (st: string, dep: Date | undefined | null) => (st === 'CANCELLED' ? null : st === 'DELAYED' ? (dep ? new Date(dep).getTime() : null) : new Date(f.schedDep).getTime());
    const fromEff = effective(f.status, f.newDep);
    const toEff = body.status === 'CANCELLED' ? null : body.status === 'DELAYED' ? (target ? target.getTime() : null) : new Date(f.schedDep).getTime();
    if (body.status === f.status && fromEff === toEff && cause === f.cause) throw new AppError(409, 'FLIGHT_UNCHANGED', 'Không có thay đổi nào so với hiện tại');
    const next = (
      await tx.query<FlightDoc>(
        `UPDATE flights SET status = $2, new_dep = $3, cause = $4, cancelled_at = $5, updated_at = $6 WHERE id = $1 RETURNING ${FLIGHT_COLS}`,
        [id, body.status, target, cause, body.status === 'CANCELLED' ? now : null, now],
      )
    ).rows[0]!;
    const change = (
      await tx.query<FlightChangeDoc>(
        `INSERT INTO flight_changes (flight_id, from_dep, to_dep, status_before, status_after, cause_before, cause_after, reason, changed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING *`,
        [id, fromEff === null ? null : new Date(fromEff), toEff === null ? null : new Date(toEff), f.status, body.status, f.cause, cause, body.reason, JSON.stringify(actorOf(auth))],
      )
    ).rows[0]!;
    await writeAudit({ actor: actorOf(auth), action: 'FLIGHT.UPDATE', entity: { type: 'flight', id }, before: { status: f.status, effectiveAt: fromEff === null ? null : new Date(fromEff) }, after: { status: body.status, effectiveAt: toEff === null ? null : new Date(toEff) }, reasonNote: body.reason, requestId }, tx);
    return { next, change, now, fromEff, toEff, statusBefore: f.status };
  });
  if (out.statusBefore !== body.status || out.fromEff !== out.toEff) {
    await onFlightTimeChanged({ flightId: id, fromDep: out.fromEff === null ? null : new Date(out.fromEff), toDep: out.toEff === null ? null : new Date(out.toEff), status: body.status });
  }
  const cfg = await getConfig('flight.thresholds', out.now);
  return { flight: toFlightDto(out.next, { delayHours: cfg.value.delayHours, lastChange: await lastChangeOf(id), now: out.now }), change: changeView(out.change) };
}

/** Tạo chuyến mô phỏng (ONTIME). (code, ngày bay theo giờ VN) phải duy nhất -> 409 FLIGHT_EXISTS. */
export async function createFlight(auth: AuthContext, body: CreateFlightBody, requestId?: string) {
  if (!airportByIata(body.origin)) throw new AppError(422, 'AIRPORT_UNKNOWN', `Mã sân bay đi "${body.origin}" không có trong danh mục`);
  if (body.dest && !airportByIata(body.dest)) throw new AppError(422, 'AIRPORT_UNKNOWN', `Mã sân bay đến "${body.dest}" không có trong danh mục`);
  if (body.dest && body.dest === body.origin) throw new AppError(422, 'FLIGHT_ROUTE_INVALID', 'Sân bay đi và đến phải khác nhau');
  const now = new Date();
  try {
    const row = await withTransaction(async (tx) => {
      const created = (
        await tx.query<FlightDoc>(
          `INSERT INTO flights (code, airline, origin, dest, sched_dep, status, cause, distance_km, sim_scenario, updated_at)
           VALUES ($1,$2,$3,$4,$5,'ONTIME','UNKNOWN',$6,$7,$8) RETURNING ${FLIGHT_COLS}`,
          [body.code, body.airline, body.origin, body.dest ?? null, new Date(body.scheduledDepartureAt), body.distanceKm ?? null, body.simScenario, now],
        )
      ).rows[0]!;
      await writeAudit({ actor: actorOf(auth), action: 'FLIGHT.CREATE', entity: { type: 'flight', id: created.id }, after: { code: created.code, flightDate: created.flightDate, origin: created.origin, dest: created.dest ?? null }, reasonNote: body.reason, requestId }, tx);
      return created;
    });
    const cfg = await getConfig('flight.thresholds', now);
    return { flight: toFlightDto(row, { delayHours: cfg.value.delayHours, lastChange: null, now }) };
  } catch (e) {
    if (isDuplicateKey(e)) throw new AppError(409, 'FLIGHT_EXISTS', 'Chuyến bay này đã tồn tại trong ngày (mã + ngày khởi hành)');
    throw e;
  }
}

type DemoDelaySync = {
  synced: boolean;
  paxCount: number;
  payerId?: string;
  stationId?: string;
  reason?: 'NO_STATION' | 'EXISTING_OWNERSHIP';
};

async function backfillLegacyDemoPassengerIdentity(tx: Db, flightId: string): Promise<number> {
  const rows = (
    await tx.query<{ id: string; fullName: string; age: number }>(
      `SELECT id, full_name, age
       FROM delay_flight_pax
       WHERE flight_id = $1
         AND simulated
         AND (gender IS NULL OR (age >= 18 AND citizen_id IS NULL))
       ORDER BY seq`,
      [flightId],
    )
  ).rows;
  for (const pax of rows) {
    const identity = legacySimulatedIdentity(pax.fullName, pax.age, pax.id);
    await tx.query(
      `UPDATE delay_flight_pax
       SET gender = COALESCE(gender, $2),
           citizen_id = CASE WHEN age >= 18 THEN COALESCE(citizen_id, $3) ELSE citizen_id END,
           updated_at = now()
       WHERE id = $1 AND simulated`,
      [pax.id, identity.gender, identity.citizenId ?? null],
    );
  }
  return rows.length;
}

/**
 * Gắn hành khách mô phỏng vào chính bản ghi flights đang có.
 * Flight row được khóa trước khi kiểm tra/ghi pax để hai request đồng thời
 * không thể sinh hai bộ hành khách khác nhau cho cùng một chuyến.
 */
async function ensurePublicDemoDelaySync(tx: Db, flight: FlightDoc): Promise<DemoDelaySync> {
  await tx.query('SELECT id FROM flights WHERE id = $1 FOR UPDATE', [flight.id]);

  // Các chuyến demo được tạo trước migration định danh có thể đã có pax nhưng thiếu
  // giới tính/CCCD. Seed lại phải tự sửa dữ liệu cũ thay vì trả về sớm.
  await backfillLegacyDemoPassengerIdentity(tx, flight.id);

  const ownership = (
    await tx.query<{ payerId: string; stationId: string; paxCount: number }>(
      `SELECT payer_id, station_id, count(*)::int AS pax_count
       FROM delay_flight_pax WHERE flight_id = $1
       GROUP BY payer_id, station_id ORDER BY payer_id, station_id`,
      [flight.id],
    )
  ).rows;
  if (ownership.length) {
    return {
      synced: true,
      paxCount: ownership.reduce((n, r) => n + r.paxCount, 0),
      payerId: ownership.length === 1 ? ownership[0]!.payerId : undefined,
      stationId: ownership.length === 1 ? ownership[0]!.stationId : undefined,
      reason: ownership.length === 1 ? undefined : 'EXISTING_OWNERSHIP',
    };
  }

  const station = (
    await tx.query<{ payerId: string; stationId: string }>(
      `SELECT p.id AS payer_id, ps.id AS station_id
       FROM payer_stations ps
       JOIN payers p ON p.id = ps.payer_id
       WHERE ps.airport_iata = $1 AND ps.active AND p.status = 'ACTIVE'
       ORDER BY CASE WHEN p.kind = 'AIRLINE' THEN 0 WHEN p.kind = 'GROUND_HANDLER' THEN 1 ELSE 2 END,
                p.code, ps.id
       LIMIT 1`,
      [flight.origin],
    )
  ).rows[0];
  if (!station) return { synced: false, paxCount: 0, reason: 'NO_STATION' };

  const passengers = buildSimulatedPassengers(randomPnrFactory());
  let created = 0;
  for (const p of passengers) {
    const category = p.age < 2 ? 'INFANT' : p.age < 12 ? 'CHILD' : 'ADULT';
    const result = await tx.query(
      `INSERT INTO delay_flight_pax
         (payer_id, station_id, flight_id, pnr, full_name, age, category, is_representative, gender, citizen_id, email, phone, special_needs, simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::text[],true)
       ON CONFLICT (flight_id, pnr, lower(full_name)) DO NOTHING`,
      [station.payerId, station.stationId, flight.id, p.pnr, p.fullName, p.age, category, p.isRepresentative, p.gender, p.citizenId ?? null, p.email ?? null, p.phone ?? null, p.specialNeeds ?? []],
    );
    created += result.rowCount;
  }

  const paxCount = (
    await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM delay_flight_pax WHERE flight_id = $1 AND payer_id = $2 AND station_id = $3', [flight.id, station.payerId, station.stationId])
  ).rows[0]?.n ?? created;
  return { synced: paxCount > 0, paxCount, payerId: station.payerId, stationId: station.stationId };
}

/** Tạo bộ dữ liệu demo công khai: xen kẽ chuyến đúng giờ và trễ 15 phút-48 giờ. */
export async function createPublicDemoFlights(body: { airport: string; date: string; direction: 'departures' | 'arrivals' }) {
  if (!airportByIata(body.airport)) throw new AppError(422, 'AIRPORT_UNKNOWN', `Mã sân bay "${body.airport}" không có trong danh mục`);

  const domesticDestinations = ['HAN', 'SGN', 'DAD', 'PQC', 'HPH', 'DLI', 'CXR', 'VII', 'VDO', 'VCS'].filter((code) => code !== body.airport);
  const internationalDestinations = ['BKK', 'SIN', 'ICN', 'NRT', 'KIX', 'HKG', 'TPE', 'KUL'];
  // 10 chuyến demo có đúng 5 nội địa + 5 quốc tế. Pattern cố ý không trùng pattern DELAYED
  // để cả hai nhóm tuyến đều có chuyến đúng giờ và chuyến trễ.
  const routeKinds = ['DOMESTIC', 'INTERNATIONAL', 'DOMESTIC', 'INTERNATIONAL', 'INTERNATIONAL', 'DOMESTIC', 'INTERNATIONAL', 'DOMESTIC', 'INTERNATIONAL', 'DOMESTIC'] as const;
  const airlines = ['Demo Vietnam', 'Demo Vietjet', 'Demo Bamboo', 'Demo Pacific'];
  const airportSeed = body.airport.split('').reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const now = new Date();

  const items = await withTransaction(async (tx) => {
    const createdItems: FlightDoc[] = [];
    let skipped = 0;
    let delayed = 0;
    let ontime = 0;
    let delaySynced = 0;
    let delaySyncUnavailable = 0;
    let passengerCount = 0;

    for (let i = 0; i < 10; i++) {
      const code = `DM${String((airportSeed * 11 + i) % 10000).padStart(4, '0')}`;
      const hour = 6 + i * 1.7;
      const schedMin = (Math.floor(hour) * 60 + (i % 2 === 0 ? 15 : 45));
      const schedDep = new Date(`${body.date}T00:00:00+07:00`);
      schedDep.setMinutes(schedMin);
      const delayedFlight = i % 2 === 1;
      // Giữ kết quả seed ổn định theo sân bay/ngày/chuyến, nhưng trải đều trên khoảng
      // 15 phút đến 48 giờ để có cả delay ngắn, qua ngày và gần 2 ngày.
      const delayMinutes = delayedFlight
        ? 15 + ((airportSeed * 97 + i * 433 + body.date.split('').reduce((n, ch) => n + ch.charCodeAt(0), 0)) % 2866)
        : 0;
      const newDep = delayedFlight ? new Date(schedDep.getTime() + delayMinutes * 60_000) : null;
      const routeKind = routeKinds[i]!;
      const outboundPartner = routeKind === 'INTERNATIONAL'
        ? internationalDestinations[(i + airportSeed) % internationalDestinations.length]!
        : domesticDestinations[(i + airportSeed) % domesticDestinations.length]!;
      // Mọi chuyến demo đều xuất phát trong nước. Khi đang xem tab "Đến", chỉ sinh
      // chuyến nội địa đến sân bay đang chọn vì origin vẫn bắt buộc là sân bay Việt Nam.
      const origin = body.direction === 'departures'
        ? body.airport
        : domesticDestinations[(i + airportSeed) % domesticDestinations.length]!;
      const dest = body.direction === 'departures' ? outboundPartner : body.airport;

      const result = await tx.query<FlightDoc>(
        `INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, distance_km, sim_scenario, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,'approve',$9)
         ON CONFLICT (code, flight_date) DO NOTHING
         RETURNING ${FLIGHT_COLS}`,
        [code, airlines[i % airlines.length], origin, dest, schedDep, newDep, delayedFlight ? 'DELAYED' : 'ONTIME', delayedFlight ? 'AIRLINE' : 'UNKNOWN', now],
      );
      let flight = result.rows[0];
      const wasCreated = !!flight;
      if (!flight) {
        skipped++;
        flight = (
          await tx.query<FlightDoc>(
            `SELECT ${FLIGHT_COLS} FROM flights
             WHERE code = $1 AND flight_date = (($2::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)
             FOR UPDATE`,
            [code, schedDep],
          )
        ).rows[0];
        if (!flight) throw new AppError(409, 'FLIGHT_CONFLICT', 'Không thể xác định chuyến bay demo sau xung đột tạo dữ liệu');
      }
      if (wasCreated && delayedFlight) {
        await tx.query(
          `INSERT INTO flight_changes (flight_id, from_dep, to_dep, status_before, status_after, cause_before, cause_after, reason, changed_by)
           VALUES ($1,$2,$3,'ONTIME','DELAYED','UNKNOWN','AIRLINE','Tạo dữ liệu demo chuyến bay trễ',$4::jsonb)`,
          [flight.id, flight.schedDep, flight.newDep, JSON.stringify({ type: 'SYSTEM', name: 'Demo' })],
        );
        delayed++;
      } else if (wasCreated) {
        ontime++;
      }

      // Backfill cả các chuyến demo đã tạo ở phiên bản cũ nhưng chưa có delay_flight_pax.
      // Không ghi đè chuyến đã được quản trị viên chỉnh sửa sang ONTIME/CANCELLED.
      if (flight.simulated && flight.status === 'DELAYED') {
        const sync = await ensurePublicDemoDelaySync(tx, flight);
        passengerCount += sync.paxCount;
        if (sync.synced) delaySynced++;
        else delaySyncUnavailable++;
      }
      if (wasCreated) createdItems.push(flight);
    }
    return { createdItems, skipped, delayed, ontime, delaySynced, delaySyncUnavailable, passengerCount };
  });

  const cfg = await getConfig('flight.thresholds', now);
  return {
    airport: body.airport,
    date: body.date,
    direction: body.direction,
    count: items.createdItems.length,
    delayed: items.delayed,
    ontime: items.ontime,
    skipped: items.skipped,
    delaySynced: items.delaySynced,
    delaySyncUnavailable: items.delaySyncUnavailable,
    passengerCount: items.passengerCount,
    items: items.createdItems.map((row) => toFlightDto(row, { delayHours: cfg.value.delayHours, lastChange: null, now })),
  };
}

/** Chèn một bộ chuyến bay mô phỏng trễ ngẫu nhiên 6-30 giờ cho sân bay/ngày đang xem. */
export async function createDemoDelayedFlights(
  auth: AuthContext,
  body: { airport: string; date: string; direction: 'departures' | 'arrivals'; count: number },
  requestId?: string,
) {
  if (!airportByIata(body.airport)) throw new AppError(422, 'AIRPORT_UNKNOWN', `Mã sân bay "${body.airport}" không có trong danh mục`);

  const destinations = ['HAN', 'SGN', 'DAD', 'PQC', 'HPH', 'DLI', 'CXR', 'VII', 'VDO', 'VCS'].filter((code) => code !== body.airport);
  const airlines = ['Demo Vietnam', 'Demo Vietjet', 'Demo Bamboo', 'Demo Pacific'];
  const now = new Date();

  const out = await withTransaction(async (tx) => {
    const items: FlightDoc[] = [];
    let skipped = 0;

    for (let i = 0; i < body.count; i++) {
      const code = `DM${100 + i}`;
      const hour = 6 + (i % 18);
      const minute = i % 2 === 0 ? 15 : 45;
      const schedDep = new Date(`${body.date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+07:00`);
      const delayMinutes = 360 + ((i * 137 + body.date.charCodeAt(body.date.length - 1)) % 1441);
      const newDep = new Date(schedDep.getTime() + delayMinutes * 60_000);
      const partner = destinations[(i + 3) % destinations.length]!;
      const origin = body.direction === 'departures' ? body.airport : partner;
      const dest = body.direction === 'departures' ? partner : body.airport;

      const result = await tx.query<FlightDoc>(
        `INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, distance_km, sim_scenario, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,'DELAYED','AIRLINE',NULL,'approve',$7)
         ON CONFLICT (code, flight_date) DO NOTHING
         RETURNING ${FLIGHT_COLS}`,
        [code, airlines[i % airlines.length], origin, dest, schedDep, newDep, now],
      );
      const created = result.rows[0];
      if (!created) {
        skipped++;
        continue;
      }

      await tx.query<FlightChangeDoc>(
        `INSERT INTO flight_changes (flight_id, from_dep, to_dep, status_before, status_after, cause_before, cause_after, reason, changed_by)
         VALUES ($1,$2,$3,'ONTIME','DELAYED','UNKNOWN','AIRLINE',$4,$5::jsonb)`,
        [created.id, created.schedDep, created.newDep!, 'Tạo dữ liệu demo chuyến bay trễ 6-30 giờ', JSON.stringify(actorOf(auth))],
      );
      await writeAudit({
        actor: actorOf(auth),
        action: 'FLIGHT.DEMO_DELAY',
        entity: { type: 'flight', id: created.id },
        after: { code: created.code, flightDate: created.flightDate, origin: created.origin, dest: created.dest ?? null, status: 'DELAYED', newDepartureAt: created.newDep },
        reasonNote: 'Tạo dữ liệu demo chuyến bay trễ',
        requestId,
      }, tx);
      items.push(created);
    }
    return { items, skipped };
  });

  const cfg = await getConfig('flight.thresholds', now);
  return {
    airport: body.airport,
    date: body.date,
    direction: body.direction,
    count: out.items.length,
    skipped: out.skipped,
    items: out.items.map((row) => toFlightDto(row, { delayHours: cfg.value.delayHours, lastChange: null, now })),
  };
}

/** Xóa chuyến chưa có tham chiếu (chưa có lịch sử đổi giờ/trạng thái); đã có -> 409 FLIGHT_IN_USE. */
export async function deleteFlight(auth: AuthContext, id: string, requestId?: string): Promise<void> {
  await withTransaction(async (tx) => {
    const f = (await tx.query<FlightDoc>(`SELECT ${FLIGHT_COLS} FROM flights WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!f) throw new AppError(404, 'FLIGHT_NOT_FOUND', 'Không tìm thấy chuyến bay');
    const refs = (await tx.query<{ n: number }>('SELECT count(*) AS n FROM flight_changes WHERE flight_id = $1', [id])).rows[0]!.n;
    if (refs > 0) throw new AppError(409, 'FLIGHT_IN_USE', 'Chuyến bay đã có lịch sử thay đổi nên không thể xóa');
    const claims = (await tx.query<{ n: number }>('SELECT count(*) AS n FROM airline_claims WHERE flight_id = $1', [id])).rows[0]!.n;
    if (claims > 0) throw new AppError(409, 'FLIGHT_IN_USE', 'Chuyến bay đã có hồ sơ quyền lợi nên không thể xóa');
    await tx.query('DELETE FROM flights WHERE id = $1', [id]);
    await writeAudit({ actor: actorOf(auth), action: 'FLIGHT.DELETE', entity: { type: 'flight', id }, before: { code: f.code, flightDate: f.flightDate, status: f.status }, requestId }, tx);
  });
}
