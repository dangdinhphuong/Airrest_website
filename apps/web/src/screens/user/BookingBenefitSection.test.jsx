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
const submit = (flight = 'vj 123') => { set('benefit-flight', flight); fireEvent.click(screen.getByTestId('benefit-check')); };
const ELIGIBLE = { eligible: true, flight: { status: 'DELAYED', delayMinutes: 240, distanceKm: 600 }, award: { adultVnd: 299000, childVnd: 150000, infantVnd: 0, childEligible: true, infantEligible: false, ageRules: { infantMaxAge: 2, childMaxAge: 12 } } };

function fill() {
  set('adult-0-fullName', 'Nguyen Van A'); set('adult-0-citizenId', '001234567890'); set('adult-0-age', '32');
}
const fillChild = () => { set('child-0-fullName', 'Be B'); set('child-0-age', '8'); };
const person = (index, type, fullName, ok, extra) => ({ index, type, fullName, ok, ...extra });

describe('BookingBenefitSection', () => {
  it('hiện số tiền từng nhóm và tuổi theo chính sách', async () => {
    api.benefit.mockResolvedValue(ELIGIBLE);
    api.verify.mockResolvedValue({ ok: true, passengers: [] });
    render(<BookingBenefitSection adultsCount={1} childrenCount={0} />);
    fill(); submit();
    expect((await screen.findByTestId('award-child')).textContent).toContain('3–12 tuổi');
    expect(screen.getByTestId('award-infant').textContent).toContain('không thuộc diện');
  });

  it('hiện lý do tiếng Việt khi không đủ điều kiện, không đối chiếu hành khách', async () => {
    api.benefit.mockResolvedValue({ eligible: false, reason: 'NOT_DISRUPTED' });
    render(<BookingBenefitSection adultsCount={1} childrenCount={0} />);
    fill(); submit();
    expect((await screen.findByTestId('benefit-ineligible')).textContent).toContain('không bị chậm');
    expect(api.benefit).toHaveBeenCalledWith('VJ123', expect.any(String));
    expect(api.verify).not.toHaveBeenCalled();
  });

  it('kiểm tra định dạng phía client, không gọi máy chủ khi sai', async () => {
    render(<BookingBenefitSection adultsCount={1} childrenCount={1} />);
    set('adult-0-citizenId', '123'); submit();
    expect(screen.getByText('CCCD gồm đúng 12 chữ số.')).toBeTruthy();
    expect(screen.getByText('Nhập họ tên trẻ em.')).toBeTruthy();
    expect(api.benefit).not.toHaveBeenCalled();
    expect(api.verify).not.toHaveBeenCalled();
  });

  it('người sai: chỉ ra trường sai, không giảm giá; khớp hết: áp dụng luôn với đúng payload', async () => {
    api.benefit.mockResolvedValue(ELIGIBLE);
    const onChange = vi.fn();
    render(<BookingBenefitSection adultsCount={1} childrenCount={1} onChange={onChange} />);
    fill(); fillChild();
    api.verify.mockResolvedValueOnce({ ok: false, passengers: [person(0, 'ADULT', 'Nguyen Van A', false, { reason: 'MISMATCH', invalidFields: ['citizenId', 'age'] }), person(1, 'CHILD', 'Be B', true)] });
    submit();
    expect((await screen.findByTestId('person-0')).textContent).toContain('CCCD, Tuổi');
    expect(onChange.mock.calls.every(([v]) => v === null)).toBe(true);
    api.verify.mockResolvedValueOnce({ ok: true, passengers: [person(0, 'ADULT', 'Nguyen Van A', true), person(1, 'CHILD', 'Be B', true)] });
    submit();
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ flightCode: 'VJ123' })));
    expect(api.verify.mock.calls[1][0]).toEqual({ flightCode: 'VJ123', flightDate: expect.any(String), passengers: [
      { type: 'ADULT', fullName: 'Nguyen Van A', citizenId: '001234567890', age: 32 },
      { type: 'CHILD', fullName: 'Be B', age: 8 }] });
  });
});
