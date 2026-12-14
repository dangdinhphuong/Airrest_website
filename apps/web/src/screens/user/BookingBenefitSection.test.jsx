// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ benefit: vi.fn(), verify: vi.fn() }));
vi.mock('../../data/subsidy', async (orig) => ({ ...(await orig()), getBenefit: api.benefit, verifyBenefit: api.verify }));
vi.mock('../../data/user', () => ({ describeApiError: (e) => e.message }));

const { default: BookingBenefitSection } = await import('./BookingBenefitSection');
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const set = (id, v) => fireEvent.change(screen.getByTestId(id), { target: { value: v } });
const check = async (flight = 'vj 123') => { set('benefit-flight', flight); fireEvent.click(screen.getByTestId('benefit-check')); };
const ELIGIBLE = { eligible: true, flight: { status: 'DELAYED', delayMinutes: 240, distanceKm: 600 }, award: { adultVnd: 299000, childVnd: 150000, infantVnd: 0, childEligible: true, infantEligible: false, ageRules: { infantMaxAge: 2, childMaxAge: 12 } } };

function fill() {
  set('adult-0-fullName', 'Nguyen Van A'); set('adult-0-citizenId', '001234567890'); set('adult-0-age', '32'); set('adult-0-gender', 'MALE');
  set('child-0-fullName', 'Be B'); set('child-0-age', '8'); set('child-0-gender', 'FEMALE');
}

describe('BookingBenefitSection', () => {
  it('hiện số tiền từng nhóm và tuổi theo chính sách', async () => {
    api.benefit.mockResolvedValue(ELIGIBLE);
    render(<BookingBenefitSection adultsCount={1} childrenCount={0} />);
    await check();
    expect((await screen.findByTestId('award-child')).textContent).toContain('3–12 tuổi');
    expect(screen.getByTestId('award-infant').textContent).toContain('không thuộc diện');
  });

  it('hiện lý do tiếng Việt khi không đủ điều kiện', async () => {
    api.benefit.mockResolvedValue({ eligible: false, reason: 'NOT_DISRUPTED' });
    render(<BookingBenefitSection adultsCount={1} childrenCount={0} />);
    await check();
    expect((await screen.findByTestId('benefit-ineligible')).textContent).toContain('không bị chậm');
    expect(api.benefit).toHaveBeenCalledWith('VJ123', expect.any(String));
  });

  it('kiểm tra định dạng phía client, không gọi verify khi sai', async () => {
    api.benefit.mockResolvedValue(ELIGIBLE);
    render(<BookingBenefitSection adultsCount={1} childrenCount={1} />);
    await check();
    await screen.findByTestId('benefit-eligible');
    set('adult-0-citizenId', '123');
    fireEvent.click(screen.getByTestId('benefit-verify'));
    expect(screen.getByText('CCCD gồm đúng 12 chữ số.')).toBeTruthy();
    expect(screen.getByText('Nhập họ tên trẻ em.')).toBeTruthy();
    expect(api.verify).not.toHaveBeenCalled();
  });

  it('chỉ ra người sai + nhãn trường, không cho áp dụng; ok thì gửi đúng payload', async () => {
    api.benefit.mockResolvedValue(ELIGIBLE);
    const onChange = vi.fn();
    render(<BookingBenefitSection adultsCount={1} childrenCount={1} onChange={onChange} />);
    await check();
    await screen.findByTestId('benefit-eligible');
    fill();
    api.verify.mockResolvedValueOnce({ ok: false, passengers: [{ index: 0, type: 'ADULT', fullName: 'Nguyen Van A', ok: false, reason: 'MISMATCH', invalidFields: ['citizenId', 'age'] }, { index: 1, type: 'CHILD', fullName: 'Be B', ok: true }] });
    fireEvent.click(screen.getByTestId('benefit-verify'));
    const bad = await screen.findByTestId('person-0');
    expect(bad.textContent).toContain('CCCD, Tuổi');
    expect(screen.queryByTestId('benefit-apply')).toBeNull();
    api.verify.mockResolvedValueOnce({ ok: true, passengers: [{ index: 0, type: 'ADULT', fullName: 'Nguyen Van A', ok: true }, { index: 1, type: 'CHILD', fullName: 'Be B', ok: true }] });
    fireEvent.click(screen.getByTestId('benefit-verify'));
    await waitFor(() => screen.getByTestId('benefit-apply'));
    expect(api.verify.mock.calls[1][0]).toEqual({ flightCode: 'VJ123', flightDate: expect.any(String), passengers: [
      { type: 'ADULT', fullName: 'Nguyen Van A', citizenId: '001234567890', flightCode: 'VJ123', age: 32, gender: 'MALE' },
      { type: 'CHILD', fullName: 'Be B', age: 8, gender: 'FEMALE' }] });
    fireEvent.click(screen.getByTestId('benefit-apply'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ flightCode: 'VJ123' }));
  });
});
