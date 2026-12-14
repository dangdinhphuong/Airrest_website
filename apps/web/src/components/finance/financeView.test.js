import { describe, expect, it } from 'vitest';
import { checkReport, cleanQuery, financeErr } from './financeView';
import { adminTabs } from '../../lib/adminNav';
import { hotelTabs } from '../../lib/hotelNav';
import { visibleTabs } from '../../lib/access';

describe('financeView', () => {
  it('cleanQuery bỏ rỗng', () => expect(cleanQuery({ a: ' x ', b: '', c: undefined })).toEqual({ a: 'x' }));
  it('checkReport', () => {
    expect(checkReport({ bookingId: '', amount: '1' }).ok).toBe(false);
    expect(checkReport({ bookingId: 'b', amount: '0' }).ok).toBe(false);
    expect(checkReport({ bookingId: 'b', amount: 'abc' }).ok).toBe(false);
    expect(checkReport({ bookingId: 'b', amount: '100.000', reference: ' r ' }).body).toEqual({ bookingId: 'b', amountVnd: 100000, reference: 'r' });
  });
  it('financeErr', () => {
    expect(financeErr({ code: 'DIRECT_COLLECTION_EXCEEDS_DUE', details: { dueVnd: 201000, recordedVnd: 100000 } })).toContain('201.000');
    expect(financeErr({ code: 'X' })).toBeNull();
  });
  it('tab gating', () => {
    const a = (p) => visibleTabs({ permissions: p }, adminTabs).map((t) => t.id);
    expect(a(['admin:payment:read'])).toContain('financeDebts');
    expect(a(['payer:finance:read'])).toContain('payerReceivables');
    expect(a(['payer:finance:read'])).not.toContain('financeDebts');
    expect(a([])).not.toContain('financeDebts');
    const h = (p) => visibleTabs({ permissions: p, hotelId: 'h' }, hotelTabs).map((t) => t.id);
    expect(h(['hotel:finance:read'])).toContain('financeDebts');
    expect(h(['booking:read'])).not.toContain('financeDebts');
  });
});
