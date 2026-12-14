import { describe, expect, it } from 'vitest';
import { ageLabels, airportOption, checkPolicyForm, emptyTier, groupByAirport, summarizeSubsidy } from './subsidyPolicies';
import { adminTabs } from '../../lib/adminNav';
import { visibleTabs } from '../../lib/access';

const ok = { airportCode: ' han ', effectiveFrom: '2026-01-01', effectiveTo: '', tiers: [{ ...emptyTier(), minDelayMinutes: '120', adultVnd: '500000' }], allowCancelled: true, bookingCapVnd: '', budgetVnd: '1000000', waiveServiceFee: false, activate: true };

describe('subsidyPolicies', () => {
  it('shapes a valid body', () => {
    const r = checkPolicyForm(ok);
    expect(r.body).toEqual({ airportCode: 'HAN', effectiveFrom: '2026-01-01', activate: true, awardRules: { tiers: [{ minDelayMinutes: 120, minDistanceKm: 0, adultVnd: 500000, childVnd: 0, infantVnd: 0 }], ageRules: { infantMaxAge: 1, childMaxAge: 11 }, childEligible: true, infantEligible: false, allowCancelled: true, bookingCapVnd: null, budgetVnd: 1000000, waiveServiceFee: false } });
  });
  it('rejects bad input', () => {
    expect(checkPolicyForm({ ...ok, airportCode: 'H' }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, effectiveTo: '2025-01-01' }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, tiers: [] }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, tiers: [{ ...emptyTier(), adultVnd: '2000000000' }] }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, tiers: [{ ...emptyTier(), adultVnd: '-1' }] }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, bookingCapVnd: 'x' }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, infantMaxAge: '6' }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, childMaxAge: '18' }).ok).toBe(false);
    expect(checkPolicyForm({ ...ok, infantMaxAge: '3', childMaxAge: '3' }).ok).toBe(false);
  });
  it('sends age rules and eligibility', () => {
    const r = checkPolicyForm({ ...ok, infantMaxAge: '2', childMaxAge: '12', infantEligible: true, childEligible: false, tiers: [{ ...emptyTier(), infantVnd: '100' }] }).body.awardRules;
    expect(r).toMatchObject({ ageRules: { infantMaxAge: 2, childMaxAge: 12 }, infantEligible: true, childEligible: false });
    expect(r.tiers[0].infantVnd).toBe(100);
    expect(ageLabels(r).child).toBe('Trẻ em (3–12 tuổi)');
    expect(airportOption({ iata: 'HAN', name: 'Nội Bài', city: 'Hà Nội' })).toBe('HAN — Nội Bài (Hà Nội)');
  });
  it('groups and summarizes', () => {
    const g = groupByAirport([{ airportCode: 'SGN', policyCode: 'P', versionNo: 1 }, { airportCode: 'HAN', policyCode: 'P', versionNo: 1 }, { airportCode: 'HAN', policyCode: 'P', versionNo: 2 }]);
    expect(g.map((x) => x.airportCode)).toEqual(['HAN', 'SGN']);
    expect(g[0].rows.map((r) => r.versionNo)).toEqual([2, 1]);
    expect(summarizeSubsidy({ awardTotalVnd: 5, subsidyUsedVnd: 3, passengers: [{ passengerType: 'ADULT' }, { passengerType: 'CHILD', active: false }] })).toEqual({ adults: 1, children: 0, award: 5, used: 3, payable: 0 });
  });
  it('tab gated by admin:payer:read', () => {
    const ids = (p) => visibleTabs({ permissions: p }, adminTabs).map((t) => t.id);
    expect(ids(['admin:payer:read'])).toContain('subsidyPolicies');
    expect(ids(['admin:payment:read'])).not.toContain('subsidyPolicies');
    expect(ids(['admin:payer:read'])).not.toContain('payerSubsidyPolicies');
    expect(ids(['payer:subsidy:read'])).toContain('payerSubsidyPolicies');
    expect(ids(['payer:subsidy:read'])).not.toContain('subsidyPolicies');
  });
});
