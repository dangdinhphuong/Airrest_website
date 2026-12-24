import { describe, expect, it } from 'vitest';
import { claimDeadline, compensationFor, rightsRows } from './flightRights';

const states = (o) => Object.fromEntries(rightsRows({ status: 'delayed', cause: 'AIRLINE', ...o }).map((r) => [r.hours, r.state]));

describe('mốc quyền lợi', () => {
  it('đánh dấu theo phút chậm, đúng biên', () => {
    expect(states({ delayMinutes: 15 })[0.25]).toBe('pending');
    expect(states({ delayMinutes: 180 })).toEqual({ 0.25: 'reached', 2: 'reached', 3: 'reached', 4: 'pending', 6: 'pending' });
    expect(states({ delayMinutes: 400 })[4]).toBe('reached');
  });
  it('mốc cần lỗi hãng không tự kết luận; chưa có giờ mới thì chưa xác định', () => {
    expect(states({ delayMinutes: 400, cause: 'UNKNOWN' })[4]).toBe('depends');
    expect(states({ delayMinutes: null })[2]).toBe('unknown');
    expect(rightsRows({ status: 'ontime' })).toEqual([]);
  });
  it('mức bồi thường theo chặng và hạn gửi', () => {
    expect(compensationFor(499, false).amount).toBe('220.000đ');
    expect(compensationFor(1160, false).amount).toBe('440.000đ');
    expect(compensationFor(1000, true).amount).toBe('55 USD');
    expect(compensationFor(null, false)).toBeNull();
    expect(claimDeadline('2026-12-24')).toBe('24/03/2027');
  });
});
