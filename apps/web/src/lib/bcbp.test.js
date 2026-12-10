import { describe, expect, it } from 'vitest';
import { ordinalToIso, parseBcbp } from './bcbp';

const SAMPLE = 'M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 226F001A0025 100';
const now = new Date(2026, 7, 10); // 10/08/2026

const buildPass = (legs) => `M${legs.length}${'TEST/PASSENGER'.padEnd(20, ' ')}E${legs.map(({
  from = 'HAN', to = 'SGN', carrier = 'ZZ', number = '0901', julian = '344', variable = '',
}) => [
  'QA123'.padEnd(7, ' '), from, to, carrier.padEnd(3, ' '), number.padStart(5, ' '),
  julian, 'Y', '012A', '00001', '1', variable.length.toString(16).padStart(2, '0'), variable,
].join('')).join('')}`;

describe('parseBcbp', () => {
  it('đọc số hiệu và ngày từ mẫu IATA', () => {
    expect(parseBcbp(SAMPLE, now)).toMatchObject({
      flight: 'AC0834', rawFlightNumber: 'AC0834', displayFlightNumber: 'AC0834',
      lookupFlightNumber: 'AC834', carrierCode: 'AC', flightNumberDigits: '0834',
      flightNumberSuffix: '', date: '2026-08-14', dateYearInferred: true,
      from: 'YUL', to: 'FRA', extractionSource: 'BARCODE', validationStatus: 'VALID', confidence: null,
    });
  });
  it('hãng 2 ký tự + số có chữ cái hậu tố', () => {
    const s = 'M1NGUYEN/AN           EXYZ789 SGNHANVN 0218A226Y012A0001 100';
    expect(parseBcbp(s, now)).toMatchObject({
      flight: 'VN0218A', lookupFlightNumber: 'VN218A', flightNumberDigits: '0218',
      flightNumberSuffix: 'A', date: '2026-08-14', from: 'SGN', to: 'HAN',
    });
  });
  it('không trả tên hay mã đặt chỗ', () => {
    expect(JSON.stringify(parseBcbp(SAMPLE, now))).not.toMatch(/DESMARAIS|ABC123/);
  });
  it('giữ số 0 ban đầu trong dữ liệu gốc và hiển thị, chỉ chuẩn hóa bản tra cứu', () => {
    const pass = buildPass([{ number: '0901' }]);
    const result = parseBcbp(pass, new Date(2026, 11, 9));
    expect(result).toMatchObject({
      flight: 'ZZ0901', rawFlightNumber: 'ZZ0901', displayFlightNumber: 'ZZ0901',
      lookupFlightNumber: 'ZZ901', carrierCode: 'ZZ', flightNumberDigits: '0901',
      flightNumberSuffix: '', date: '2026-12-10',
    });
    expect(result.legs).toHaveLength(1);
  });
  it('nhận carrier có chữ số, mã 3 ký tự và hậu tố chuyến bay', () => {
    const pass = buildPass([
      { carrier: '2Z', number: '0007A' },
      { carrier: 'A7C', number: '0012', from: 'SGN', to: 'DAD' },
    ]);
    const result = parseBcbp(pass, new Date(2026, 11, 9));
    expect(result.flight).toBe('2Z0007A');
    expect(result.lookupFlightNumber).toBe('2Z7A');
    expect(result.flightNumberSuffix).toBe('A');
    expect(result.legs[1]).toMatchObject({ flight: 'A7C0012', lookupFlightNumber: 'A7C12', from: 'SGN', to: 'DAD' });
  });
  it('đọc đủ 2 chặng khi có phần mở rộng khác độ dài giữa các chặng', () => {
    const pass = buildPass([
      { carrier: 'ZZ', number: '0901', variable: '>60000' },
      { from: 'SGN', to: 'DAD', carrier: 'VN', number: '0218', julian: '345', variable: '00' },
    ]);
    expect(parseBcbp(pass, new Date(2026, 11, 9))).toMatchObject({
      flight: 'ZZ0901', from: 'HAN', to: 'SGN',
      legs: [
        { flight: 'ZZ0901', date: '2026-12-10', from: 'HAN', to: 'SGN' },
        { flight: 'VN0218', date: '2026-12-11', from: 'SGN', to: 'DAD' },
      ],
    });
  });
  it('từ chối chuỗi không phải thẻ lên tàu', () => {
    for (const bad of ['', 'hello', 'https://example.com/ve', 'M1' + 'x'.repeat(20), null, undefined]) expect(parseBcbp(bad, now)).toBeNull();
  });
  it('từ chối ngày ngoài 1-366', () => {
    expect(parseBcbp(SAMPLE.replace(' 226F', ' 999F'), now)).toBeNull();
    expect(parseBcbp(buildPass([{ julian: '000' }]), now)).toBeNull();
    expect(parseBcbp(buildPass([{ julian: '34A' }]), now)).toBeNull();
  });
  it('từ chối BCBP bị cắt, độ dài phần mở rộng sai và khai báo chặng thiếu', () => {
    const oneLeg = buildPass([{}]);
    const twoLegs = buildPass([{}, { from: 'SGN', to: 'DAD' }]);
    expect(parseBcbp(oneLeg.slice(0, 58), now)).toBeNull();
    expect(parseBcbp(`${oneLeg.slice(0, 58)}GG`, now)).toBeNull();
    expect(parseBcbp(`${oneLeg.slice(0, 58)}05`, now)).toBeNull();
    expect(parseBcbp(twoLegs.slice(0, 60), now)).toBeNull();
    expect(parseBcbp(`M5${oneLeg.slice(2)}`, now)).toBeNull();
  });
  it('từ chối sân bay, carrier hoặc số chuyến bay sai cấu trúc', () => {
    expect(parseBcbp(buildPass([{ from: 'HA7' }]), now)).toBeNull();
    expect(parseBcbp(buildPass([{ carrier: 'Z!' }]), now)).toBeNull();
    expect(parseBcbp(buildPass([{ number: '12345' }]), now)).toBeNull();
  });
});

describe('ordinalToIso', () => {
  it('chọn năm gần hôm nay nhất (qua năm)', () => {
    expect(ordinalToIso(5, new Date(2026, 11, 28))).toBe('2027-01-05');
    expect(ordinalToIso(360, new Date(2027, 0, 3))).toBe('2026-12-26');
  });
  it('366 chỉ hợp lệ ở năm nhuận', () => {
    expect(ordinalToIso(366, new Date(2026, 11, 30))).toBeNull();
    expect(ordinalToIso(366, new Date(2028, 11, 20))).toBe('2028-12-31');
  });
  it('từ chối ngày không nguyên, không hợp lệ hoặc tham chiếu không hợp lệ', () => {
    for (const day of [0, 367, 3.5, NaN, '344']) expect(ordinalToIso(day, now)).toBeNull();
    expect(ordinalToIso(344, new Date(NaN))).toBeNull();
  });
});
