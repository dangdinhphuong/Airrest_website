import { randomInt } from 'node:crypto';
import { db } from '../../database/pg';
import { AppError } from '../../lib/errors';
import { env } from '../../config/env';
import type { AuthContext } from '../../lib/jwt';
import { actorOf } from '../audit';
import { buildSimulatedPassengers, randomPnrFactory } from './demoPassengers';
import { ingestFlight, type IngestResult } from './ingest';
import { payerScope } from './queries';

/** Nút "Tạo chuyến bay delay": sinh chuyến + hành khách mô phỏng cho trạm của tài khoản rồi đẩy qua ingestFlight (không ghi thẳng DB). */
export async function simulateDelayFlight(auth: AuthContext): Promise<IngestResult> {
  if (!env.DELAY_SIM_ENABLED) throw new AppError(403, 'DELAY_SIM_DISABLED', 'Tính năng tạo chuyến mô phỏng đang tắt');
  const { payerId, stationId } = payerScope(auth);
  const st = (await db.query<{ id: string; airportIata: string }>('SELECT id, airport_iata FROM payer_stations WHERE payer_id = $1 AND active AND ($2::uuid IS NULL OR id = $2) ORDER BY created_at, id LIMIT 1', [payerId, stationId])).rows[0];
  if (!st) throw new AppError(409, 'NO_STATION', 'Tài khoản chưa có trạm sân bay hoạt động');
  const latest = (await db.query<{ id: string; code: string; airline: string; origin: string; dest: string | null; schedDep: Date }>(
    'SELECT id, code, airline, origin, dest, sched_dep FROM flights WHERE origin = $1 ORDER BY seq DESC LIMIT 1',
    [st.airportIata],
  )).rows[0];
  if (!latest) throw new AppError(409, 'NO_FLIGHT', 'Chưa có chuyến bay nào trong bảng flights');

  const delayHours = randomInt(6, 31);
  const sched = new Date(latest.schedDep);
  const delayUntil = new Date(sched.getTime() + delayHours * 3600_000);
  const code = latest.code;
  const airline = latest.airline;
  const dest = latest.dest;

    const newPnr = randomPnrFactory();
    let passengers = buildSimulatedPassengers(newPnr);
    // PNR trùng với chuyến khác (đã có trong DB) -> đổi sang PNR mới, giữ nguyên cấu trúc nhóm.
    const used = [...new Set(passengers.map((p) => p.pnr))];
    const taken = new Set((await db.query<{ pnr: string }>('SELECT DISTINCT pnr FROM delay_flight_pax WHERE pnr = ANY($1::text[])', [used])).rows.map((r) => r.pnr));
    if (taken.size) {
      const remap = new Map([...taken].map((p) => [p, newPnr()]));
      passengers = passengers.map((p) => ({ ...p, pnr: remap.get(p.pnr) ?? p.pnr }));
    }
    try {
      return await ingestFlight(
        { payerId, stationId: st.id, actor: actorOf(auth), source: 'SIMULATION', accountId: auth.sub },
        { flight: { code, airline, origin: st.airportIata, dest, scheduledDepartureAt: sched.toISOString(), newDepartureAt: delayUntil.toISOString(), status: 'DELAYED', cause: 'AIRLINE' }, passengers },
        { simulated: true, createOnly: true },
      );
    } catch (e) {
      if (e instanceof AppError && e.code === 'FLIGHT_EXISTS') {
        return await ingestFlight(
          { payerId, stationId: st.id, actor: actorOf(auth), source: 'SIMULATION', accountId: auth.sub },
          { flight: { code, airline, origin: st.airportIata, dest, scheduledDepartureAt: sched.toISOString(), newDepartureAt: delayUntil.toISOString(), status: 'DELAYED', cause: 'AIRLINE' }, passengers },
          { simulated: true, createOnly: false },
        );
      }
      throw e;
    }
}
