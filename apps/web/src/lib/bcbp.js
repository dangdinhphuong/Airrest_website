// Chỉ trả thông tin chuyến bay từ IATA BCBP (Resolution 792).
// Không đưa tên hành khách, mã đặt chỗ hoặc ghế vào kết quả.
const pad = (n) => String(n).padStart(2, '0');

// BCBP chỉ ghi ngày thứ tự trong năm; năm bên dưới là suy đoán theo ngày hiện tại.
export function ordinalToIso(ordinal, now = new Date()) {
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 366 || !Number.isFinite(now.getTime())) return null;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let best = null;
  for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
    const d = Date.UTC(y, 0, ordinal);
    if (new Date(d).getUTCFullYear() !== y) continue; // 366 không hợp lệ ở năm không nhuận
    if (best === null || Math.abs(d - today) < Math.abs(best - today)) best = d;
  }
  const date = best === null ? null : new Date(best);
  return date ? `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` : null;
}

// 23 ký tự header, sau đó mỗi chặng có 35 ký tự bắt buộc, 2 ký tự độ dài hex
// và phần mở rộng có độ dài tương ứng. Giữ nguyên số 0 ở đầu khi hiển thị.
export function parseBcbp(text, now = new Date()) {
  const s = String(text ?? '');
  if (s.length < 60 || s[0] !== 'M' || !/^[1-4]$/.test(s[1])) return null;

  const legs = [];
  let offset = 23;
  for (let index = 0; index < Number(s[1]); index += 1) {
    if (s.length < offset + 37) return null;
    const from = s.slice(offset + 7, offset + 10);
    const to = s.slice(offset + 10, offset + 13);
    const carrierCode = s.slice(offset + 13, offset + 16).trim();
    const number = s.slice(offset + 16, offset + 21).trim();
    const flightMatch = /^(\d{1,4})([A-Z]?)$/.exec(number);
    const julian = s.slice(offset + 21, offset + 24);
    const variableSize = s.slice(offset + 35, offset + 37);
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) ||
        !/^[A-Z0-9]{2,3}$/.test(carrierCode) || !flightMatch ||
        !/^\d{3}$/.test(julian) || !/^[0-9A-Fa-f]{2}$/.test(variableSize)) return null;

    const date = ordinalToIso(Number(julian), now);
    if (!date) return null;
    offset += 37 + parseInt(variableSize, 16);
    if (offset > s.length) return null;

    const flightNumberDigits = flightMatch[1];
    const flightNumberSuffix = flightMatch[2] || '';
    const rawFlightNumber = `${carrierCode}${number}`;
    legs.push({
      flight: rawFlightNumber, // Alias tương thích với ScanTicket/onResult.
      rawFlightNumber,
      displayFlightNumber: rawFlightNumber,
      lookupFlightNumber: `${carrierCode}${flightNumberDigits.replace(/^0+(?=\d)/, '')}${flightNumberSuffix}`,
      carrierCode,
      flightNumberDigits,
      flightNumberSuffix,
      date,
      dateYearInferred: true,
      from,
      to,
    });
  }

  return { ...legs[0], legs, extractionSource: 'BARCODE', validationStatus: 'VALID', confidence: null };
}
