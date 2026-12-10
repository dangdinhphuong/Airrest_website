import { z } from 'zod';
import { env } from '../../config/env';
import { airportByIata } from '../../data/airports';
import { logger } from '../../lib/logger';
import { isBlocked, mask } from './understand';

// Đọc giúp chữ OCR của thẻ lên tàu khi bộ regex ở trình duyệt (lib/ticketText.js) không rút ra được số hiệu + ngày bay.
// Chỉ nhận CHỮ (trình duyệt đã bỏ tên và mã đặt chỗ), không nhận ảnh. Model 3B hay bịa nên mọi trường phải CÓ CĂN CỨ trong chính chữ OCR.
export const ticketBodySchema = z.object({ text: z.string().trim().min(8).max(1500) });
export type TicketFields = { flight: string; date: string; from?: string; to?: string; time?: string };

const SYSTEM = `Bạn rút thông tin từ chữ OCR (có thể sai chữ, lẫn lộn) của thẻ lên tàu / vé máy bay.
Trả JSON: flight (số hiệu chuyến như VN7132, QH1234; bỏ dấu cách), date (YYYY-MM-DD, ngày KHỞI HÀNH), from và to (mã sân bay 3 chữ in hoa), time (HH:MM giờ khởi hành 24 giờ).
Chỉ lấy thứ có trong văn bản, KHÔNG suy đoán. Không chắc hoặc không có thì để null. Không lấy giờ ra cổng/giờ lên tàu làm giờ khởi hành. Năm 2 chữ số (15) là 20xx.`;
const SHOTS: [string, object][] = [
  ['BOARDING PASS Ho Chi Minh(SGN) Da Nang(DAD) 16 AUG 15 VN 7132 Departure 20:05 Gate 12 Boarding 19:35', { flight: 'VN7132', date: '2015-08-16', from: 'SGN', to: 'DAD', time: '20:05' }],
  ['Flight VJ 456  Date: 05/12/2026  HAN > SGN  Dep 6:40 AM', { flight: 'VJ456', date: '2026-12-05', from: 'HAN', to: 'SGN', time: '06:40' }],
  ['Thank you for flying with us. Seat 14A. Have a nice trip.', { flight: null, date: null, from: null, to: null, time: null }],
];
const nullable = (type: string) => ({ type: [type, 'null'] });
const FORMAT = {
  type: 'object',
  properties: { flight: nullable('string'), date: nullable('string'), from: nullable('string'), to: nullable('string'), time: nullable('string') },
  required: ['flight', 'date', 'from', 'to', 'time'], additionalProperties: false,
};
const outSchema = z.object({
  flight: z.string().nullable().catch(null), date: z.string().nullable().catch(null), from: z.string().nullable().catch(null),
  to: z.string().nullable().catch(null), time: z.string().nullable().catch(null),
});

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAY_MS = 86_400_000;
const num = (n: number) => `(?<!\\d)0?${n}(?!\\d)`;
const validDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && new Date(`${iso}T00:00:00Z`).toISOString().startsWith(iso);
// Nếu frontend chưa che thông tin cá nhân thì dừng tại backend, trước khi gọi model.
// Các tên không có nhãn vẫn cần lớp tối thiểu hóa OCR chặt hơn ở đầu vào frontend.
const PERSONAL_FIELD = /\b(?:PNR|BOOKING\s*(?:REF(?:ERENCE)?|CODE)|RECORD\s+LOCATOR|E-?TICKET|PASSENGER(?:\s+NAME)?|FULL\s+NAME|NAME|PAX)\b|\b(?:MR|MRS|MS|MISS|MSTR)\.?\s+[A-ZÀ-Ỹ]{2,}/i;
const BOOKING_CODE = /\b(?:PNR|BOOKING(?:\s+(?:REF(?:ERENCE)?|CODE))?|RECORD\s+LOCATOR)\b[\s:.#-]*[A-Z0-9]{4,8}\b/gi;

// Only explicitly labeled, shape-checked flight data may cross the Ollama boundary.
// Raw OCR can include unlabelled LAST/FIRST names and PNRs that redaction misses.
const FLIGHT_FIELD = /(?:^|[^A-Z0-9])(?:FLIGHT(?:\s*(?:NO\.?|NUMBER))?|FLT|CHUYẾN\s+BAY|CHUYEN\s+BAY)\s*[:#.-]?\s*([A-Z0-9]{2}\s*\d{1,4})(?![A-Z0-9])/i;
const DATE_FIELD = /(?:^|[^A-Z0-9])(?:DATE|NGÀY\s+BAY|NGAY\s+BAY)\s*[:#.-]?\s*(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s*(?:\d{2,4})?|\d{1,2}\s*[/.\-]\s*\d{1,2}\s*[/.\-]\s*\d{2,4})(?![A-Z0-9])/i;
const DEPARTURE_FIELD = /(?:^|[^A-Z])(?:DEPARTURE|DEP)(?:\s+TIME)?\s*[:#.-]?\s*((?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[AP]M)?)(?![A-Z0-9])/i;

function allowlistedTicketText(src: string): string | null {
  const flight = FLIGHT_FIELD.exec(src)?.[1]?.replace(/\s+/g, '').toUpperCase();
  const date = DATE_FIELD.exec(src)?.[1]?.toUpperCase().replace(/\s+/g, ' ').trim();
  if (!flight || !date) return null;

  const fields = [`Flight ${flight}`, `Date ${date}`];
  const airport = (label: string) => {
    const value = new RegExp(`(?:^|[^A-Z])${label}\\s*[:#.-]?\\s*([A-Z]{3})(?![A-Z])`, 'i').exec(src)?.[1]?.toUpperCase();
    return value && airportByIata(value) ? value : null;
  };
  const from = airport('FROM');
  const to = airport('TO');
  if (from && to && from !== to) fields.push(`From ${from}`, `To ${to}`);
  const departure = DEPARTURE_FIELD.exec(src)?.[1]?.toUpperCase().replace(/\s+/g, ' ').trim();
  if (departure) fields.push(`Departure ${departure}`);
  return fields.join('\n');
}

// Mỗi trường phải thật sự xuất hiện trong chữ OCR (model bịa thì bỏ). Thiếu số hiệu hoặc ngày thì coi như không đọc được (null).
export function safeTicket(src: string, out: unknown, now = new Date()): TicketFields | null {
  const p = outSchema.safeParse(out);
  if (!p.success) return null;
  const up = src.toUpperCase();
  const flight = p.data.flight?.toUpperCase().replace(/\s+/g, '') ?? '';
  const parts = /^([A-Z0-9]{2})(\d{1,4})$/.exec(flight);
  if (!parts) return null;
  const evidence = up.replace(BOOKING_CODE, ' ');
  if (!new RegExp(`(?<![A-Z0-9])${parts[1]}\\s*${parts[2]}(?![A-Z0-9])`).test(evidence)) return null;

  const date = p.data.date ?? '';
  if (!validDate(date)) return null;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const hasMonth = new RegExp(num(m)).test(up) || up.includes(MONTHS[m - 1]!) || new RegExp(`THÁNG\\s*0?${m}(?!\\d)`).test(up);
  if (!new RegExp(num(d)).test(up) || !hasMonth) return null;
  // Năm: chỉ tin khi chính chữ OCR có (2026, hoặc 15 đứng ngay sau tên tháng/dấu phân cách ngày như "AUG 15", "/26"). Model hay bịa năm (vd 2023):
  // không có căn cứ thì bỏ năm của model, lấy lần gần nhất ngày/tháng đó tới (như bộ regex ở trình duyệt). Vì "20" của giờ 20:05 không phải năm nên không dò số 2 chữ số trơ trọi.
  const yy = String(y).slice(2);
  const yearInText = up.includes(String(y)) || new RegExp(`(?:${MONTHS.join('|')}|[/.-])\\s*'?${yy}(?!\\d)`).test(up);
  let isoDate = date;
  if (!yearInText) {
    const cut = now.getTime() - 2 * DAY_MS; // thẻ vừa bay hôm qua vẫn nhận
    const at = (yr: number) => Date.UTC(yr, m - 1, d);
    const yr = at(now.getUTCFullYear()) >= cut ? now.getUTCFullYear() : now.getUTCFullYear() + 1;
    isoDate = new Date(at(yr)).toISOString().slice(0, 10);
    if (!validDate(isoDate)) return null; // vd 29/02 không có ở năm đó
  }

  const res: TicketFields = { flight, date: isoDate };
  const code = (v: string | null) => (v && /^[A-Z]{3}$/.test(v.toUpperCase()) && new RegExp(`(?<![A-Z])${v.toUpperCase()}(?![A-Z])`).test(up) ? v.toUpperCase() : null);
  const from = code(p.data.from); const to = code(p.data.to);
  if (from && to && from !== to) { res.from = from; res.to = to; }
  const tm = /^(\d{2}):(\d{2})$/.exec(p.data.time ?? '');
  if (tm && Number(tm[1]) < 24 && Number(tm[2]) < 60 && new RegExp(`(?<!\\d)${tm[2]}(?!\\d)`).test(up) && (new RegExp(num(Number(tm[1]))).test(up) || new RegExp(num(Number(tm[1]) % 12)).test(up))) res.time = `${tm[1]}:${tm[2]}`;
  return res;
}

export const ticketRequest = (src: string) => ({
  model: env.OLLAMA_MODEL, stream: false, keep_alive: '30m', format: FORMAT,
  options: { temperature: 0, num_ctx: 2048, num_predict: 120 },
  messages: [{ role: 'system', content: SYSTEM }, ...SHOTS.flatMap(([a, b]) => [{ role: 'user', content: a }, { role: 'assistant', content: JSON.stringify(b) }]), { role: 'user', content: src }],
});

const MAX_PENDING = 2;
let pending = 0;

// Không bao giờ ném lỗi: AI tắt/lỗi/quá hạn/kết quả không có căn cứ đều trả null (trình duyệt báo không đọc được và mời nhập tay).
export async function extractTicket(text: string, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<TicketFields | null> {
  if (!env.AI_CHAT_ENABLED || pending >= MAX_PENDING) return null;
  if (PERSONAL_FIELD.test(text)) return null;
  const masked = mask(text);
  if (isBlocked(masked)) return null;
  const src = allowlistedTicketText(masked);
  if (!src) return null;
  pending += 1;
  const t0 = Date.now();
  try {
    const res = await fetchImpl(`${env.OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(env.AI_CHAT_TIMEOUT_MS),
      body: JSON.stringify(ticketRequest(src)),
    });
    if (!res.ok) throw new Error(`ollama ${res.status}`);
    const data = (await res.json()) as { message?: { content?: string } };
    const out = safeTicket(src, JSON.parse(data.message?.content ?? ''), now);
    logger.info({ ok: !!out, ms: Date.now() - t0 }, 'chat.ticket'); // không ghi nội dung chữ OCR
    return out;
  } catch (e) {
    logger.warn({ err: (e as Error).message, ms: Date.now() - t0 }, 'chat.ticket failed');
    return null;
  } finally {
    pending -= 1;
  }
}
