// Phân tích chữ OCR từ ảnh thẻ lên tàu/vé điện tử: số hiệu chuyến bay, ngày bay, giờ khởi hành, tuyến bay.
// OCR hay đọc nhầm ký tự (vd. "16" thành "1€" hoặc "18") nên mọi kết quả từ đây phải để người dùng kiểm tra lại.
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// Hãng phổ biến: chỉ để ưu tiên khi có nhiều ứng viên số hiệu, không dùng để loại.
const CARRIERS = new Set(['VN', 'VJ', 'QH', 'BL', 'VU', 'SQ', 'TG', 'MH', 'CX', 'KE', 'OZ', 'JL', 'NH', 'BR', 'CI', 'CZ', 'MU', 'CA', 'EK', 'QR', 'EY', 'TR', 'AK', 'FD', 'QF', 'GA', 'PR', '5J', 'D7', 'OD']);
const pad = (n) => String(n).padStart(2, '0');
const digitsOf = (s) => s.replace(/[Oo]/g, '0').replace(/[lI|!]/g, '1').replace(/€/g, '6').replace(/[Ss]/g, '5').replace(/B/g, '8');

function nearestYear(month, day, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let best = null;
  for (const y of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
    const d = new Date(y, month, day);
    if (d.getMonth() !== month) continue;
    if (!best || Math.abs(d - today) < Math.abs(best - today)) best = d;
  }
  return best?.getFullYear() ?? today.getFullYear();
}

function findDate(text, now) {
  const re = new RegExp(`([0-9OolI|€!]{1,2})\\s*[-/ ]?\\s*(${MONTHS.join('|')})[A-Z]*\\.?\\s*[-/ ,]?\\s*([0-9OolI|€!]{4}|[0-9OolI|€!]{2})?(?![0-9]|\\s?[:.][0-9])`, 'gi');
  for (const m of text.matchAll(re)) {
    const day = Number(digitsOf(m[1]));
    const month = MONTHS.indexOf(m[2].toUpperCase());
    if (!(day >= 1 && day <= 31)) continue;
    let year = m[3] ? Number(digitsOf(m[3])) : NaN;
    if (year < 100) year += 2000;
    if (!(year >= 2000 && year <= 2100)) year = nearestYear(month, day, now);
    const d = new Date(year, month, day);
    if (d.getMonth() !== month) continue; // 31 FEB và tương tự
    return `${year}-${pad(month + 1)}-${pad(day)}`;
  }
  const num = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (num) {
    const [day, month, year] = [Number(num[1]), Number(num[2]) - 1, Number(num[3])];
    const d = new Date(year, month, day);
    if (d.getMonth() === month && d.getDate() === day) return `${year}-${pad(month + 1)}-${pad(day)}`;
  }
  return null;
}

function findFlight(text) {
  const up = text.toUpperCase();
  const cands = [...up.matchAll(/(?<![A-Z0-9])([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{3,4}[A-Z]?)(?![A-Z0-9])/g)]
    .filter((m) => m[1] !== 'AM' && m[1] !== 'PM')
    .map((m) => {
      // shortcut: OCR hay tách "V" thành "W" (VN272 -> WN272); chỉ sửa khi bản sửa là hãng quen thuộc, hãng thật bắt đầu bằng W (WN, W6...) không có ở các sân bay này.
      const carrier = !CARRIERS.has(m[1]) && CARRIERS.has(m[1].replace(/W/g, 'V')) ? m[1].replace(/W/g, 'V') : m[1];
      // Giữ chính xác chuỗi số đọc được. Chuẩn hoá bỏ số 0 chỉ áp dụng cho lookup.
      return { code: `${carrier}${m[2]}`, at: m.index, carrier };
    });
  const known = cands.find((c) => CARRIERS.has(c.carrier));
  if (known) return known.code;
  const label = up.search(/FLIGHT/);
  return (cands.find((c) => label >= 0 && c.at > label) ?? cands[0])?.code ?? null;
}

function findRoute(text) {
  const up = text.toUpperCase();
  const paren = [...up.matchAll(/[([{]\s*([A-Z]{3})\s*[)\]}]/g)].map((m) => m[1]);
  if (paren.length >= 2 && paren[0] !== paren[1]) return { from: paren[0], to: paren[1] };
  const slash = up.match(/(?<![A-Z])([A-Z]{3})\s*(?:\/|->|→|-|>)\s*([A-Z]{3})(?![A-Z])/);
  return slash && slash[1] !== slash[2] ? { from: slash[1], to: slash[2] } : {};
}

// Giờ khởi hành: giờ đầu tiên đứng sau nhãn "Departure"; không có nhãn thì bỏ qua (tránh nhầm với giờ ra cổng).
function findTime(text) {
  const at = text.search(/dep(arture|\.)?/i);
  if (at < 0) return null;
  const m = text.slice(at).match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*([AaPp][Mm])?/);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2]);
  if (m[3]) { const pm = m[3].toLowerCase() === 'pm'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null;
}

// -> { flight, date, time?, from?, to? } hoặc null nếu thiếu số hiệu hoặc ngày.
export function parseTicketText(text, now = new Date()) {
  const t = String(text ?? '');
  const flight = findFlight(t);
  const date = findDate(t, now);
  if (!flight || !date) return null;
  const out = { flight, date, ...findRoute(t) };
  const time = findTime(t);
  if (time) out.time = time;
  return out;
}

// Kết quả OCR luôn cần xác nhận. Regex đúng định dạng không chứng minh rằng
// ký tự đã được Tesseract đọc đúng (ví dụ Z7 thay cho ZZ).
export function assessTicketText(text, now = new Date()) {
  const parsed = parseTicketText(text, now);
  const date = parsed?.date || findDate(String(text ?? ''), now);
  let flight = parsed?.flight;

  // Giữ ứng viên chưa thể phân tích để người dùng có thể sửa, không suy diễn
  // chữ Z từ số 7. Chỉ xét dòng sau nhãn chuyến bay, tránh số PNR/điện thoại.
  if (!flight && date) {
    const lines = String(text ?? '').split(/\r?\n/);
    const labelAt = lines.findIndex((line) => /\b(?:FLIGHT|FLT|CHUYEN BAY|CHUYẾN BAY)\b/i.test(line));
    const window = labelAt < 0 ? [] : lines.slice(labelAt, labelAt + 3);
    flight = window.join(' ').match(/(?<![A-Z0-9])\d{5,6}(?![A-Z0-9])/i)?.[0] || null;
  }
  if (!flight || !date) return null;
  return {
    ...(parsed || { date, ...findRoute(String(text ?? '')) }),
    flight,
    rawFlightNumber: flight,
    displayFlightNumber: flight,
    lookupFlightNumber: flight.replace(/^([A-Z0-9]{2,3})0+(?=\d)/, '$1'),
    extractionSource: 'OCR',
    validationStatus: 'AMBIGUOUS',
    confidence: null,
    ambiguousFields: ['flight'],
  };
}

// Chỉ gửi các trường bay được cấu trúc lại. Không truyền bất kỳ dòng OCR tự do
// nào vì tên dạng LAST/FIRST và PNR không nhãn không thể ẩn an toàn bằng regex.
export function redactTicketText(text) {
  const t = String(text ?? '');
  if (!t.trim()) return '';
  const labeledFlight = /\b(?:FLIGHT|FLT|CHUYẾN BAY|CHUYEN BAY)\s*(?:NO\.?|NUMBER|#)?\s*[:#.-]?\s*([A-Z0-9]{2,3}\s?\d{1,4}[A-Z]?)(?![A-Z0-9])/i.exec(t)?.[1];
  const flight = labeledFlight ? findFlight(labeledFlight) : null;
  const date = findDate(t, new Date());
  const route = findRoute(t);
  const time = findTime(t);
  if (!flight || !date) return '';
  const displayDate = date ? date.split('-').reverse().join('/') : null;
  return [
    flight && `Flight ${flight}`,
    displayDate && `Date ${displayDate}`,
    route.from && `From ${route.from}`,
    route.to && `To ${route.to}`,
    time && `Departure ${time}`,
  ].filter(Boolean).join('\n');
}
