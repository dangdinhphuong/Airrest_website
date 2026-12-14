import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();
vi.mock('../lib/api', () => ({ api: { get: (...a) => get(...a), post: (...a) => post(...a) } }));
import { awardGroups, getBenefit, limitNotice, verifyBenefit } from './subsidy';

beforeEach(() => vi.clearAllMocks());
describe('subsidy client', () => {
  it('getBenefit gọi GET công khai và trả benefit', async () => {
    get.mockResolvedValue({ benefit: { eligible: true } });
    expect(await getBenefit('VJ123', '2026-12-20')).toEqual({ eligible: true });
    expect(get).toHaveBeenCalledWith('/api/v1/subsidy/benefit', { auth: false, query: { flightCode: 'VJ123', flightDate: '2026-12-20' } });
  });
  it('verifyBenefit gửi body nguyên vẹn, không auth', async () => {
    post.mockResolvedValue({ subsidy: { ok: true } });
    const body = { flightCode: 'VJ123', flightDate: '2026-12-20', passengers: [] };
    expect(await verifyBenefit(body)).toEqual({ ok: true });
    expect(post).toHaveBeenCalledWith('/api/v1/subsidy/verify', body, { auth: false });
  });
});
describe('award helpers', () => {
  it('nhãn tuổi lấy từ ageRules, đánh dấu nhóm không hưởng', () => {
    const g = awardGroups({ adultVnd: 299000, childVnd: 150000, infantVnd: 0, childEligible: true, infantEligible: false, ageRules: { infantMaxAge: 2, childMaxAge: 12 } });
    expect(g.map((x) => x.label)).toEqual(['Người lớn (từ 13 tuổi)', 'Trẻ em (3–12 tuổi)', 'Em bé (0–2 tuổi)']);
    expect(g.map((x) => x.eligible)).toEqual([true, true, false]);
  });
  it('limitNotice chỉ khi bị giới hạn', () => {
    expect(limitNotice({ limitedBy: null, awardTotalVnd: 299000, subsidyUsedVnd: 299000 })).toBeNull();
    expect(limitNotice({ limitedBy: 'ROOM_AMOUNT', awardTotalVnd: 299000, subsidyUsedVnd: 200000 })).toMatch(/299\.000.*200\.000.*tiền phòng thấp hơn/);
    expect(limitNotice({ limitedBy: 'BUDGET', awardTotalVnd: 1, subsidyUsedVnd: 0 })).toMatch(/ngân sách chính sách không đủ/);
  });
});
