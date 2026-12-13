import { describe, expect, it } from 'vitest';
import { defaultSelected, identityComplete, toggleGroup, toggleId } from './payerDelay';

const groups = [
  { pnr: 'AAA111', passengers: [{ id: 'a', age: 40, gender: 'MALE', citizenId: '999000000001' }, { id: 'b', age: 12, gender: 'FEMALE' }] },
  { pnr: 'BBB222', passengers: [{ id: 'c', age: 17, gender: 'MALE' }] },
];

describe('chọn khách nhận phòng', () => {
  it('mặc định chọn hết', () => {
    expect([...defaultSelected(groups)].sort()).toEqual(['a', 'b', 'c']);
    expect(defaultSelected(undefined).size).toBe(0);
  });
  it('bỏ/chọn một khách không đổi tập gốc', () => {
    const s = defaultSelected(groups);
    const n = toggleId(s, 'a');
    expect(n.has('a')).toBe(false);
    expect(s.has('a')).toBe(true);
  });
  it('chọn/bỏ cả nhóm', () => {
    const s = toggleGroup(defaultSelected(groups), groups[0]);
    expect([...s]).toEqual(['c']);
    expect([...toggleGroup(s, groups[0])].sort()).toEqual(['a', 'b', 'c']);
  });
  it('không chọn khách thiếu giới tính hoặc CCCD bắt buộc', () => {
    const incomplete = [
      { pnr: 'CCC333', passengers: [
        { id: 'd', age: 22, gender: 'MALE' },
        { id: 'e', age: 15, gender: 'FEMALE' },
        { id: 'f', age: 30, citizenId: '999000000006' },
      ] },
    ];
    expect(identityComplete(incomplete[0].passengers[0])).toBe(false);
    expect(identityComplete(incomplete[0].passengers[1])).toBe(true);
    expect(identityComplete(incomplete[0].passengers[2])).toBe(false);
    expect([...defaultSelected(incomplete)]).toEqual(['e']);
    expect([...toggleGroup(new Set(), incomplete[0])]).toEqual(['e']);
  });
});
