import { describe, expect, it } from 'vitest';
import { payableEligible } from '../services/finance/receivablesPayables';
describe('Finance MVP receivable/payable rules',()=>{
  it('requires confirmed debt and verified funding for payable eligibility',()=>{
    expect(payableEligible({direction:'PAYABLE',debtState:'CONFIRMED',confirmedMinor:100,settledMinor:0,fundingVerifiedMinor:100})).toBe(true);
    expect(payableEligible({direction:'PAYABLE',debtState:'CONFIRMED',confirmedMinor:100,settledMinor:0,fundingVerifiedMinor:99})).toBe(false);
    expect(payableEligible({direction:'RECEIVABLE',debtState:'CONFIRMED',confirmedMinor:100,settledMinor:0,fundingVerifiedMinor:100})).toBe(false);
  });
});
