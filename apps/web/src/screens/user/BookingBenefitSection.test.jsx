// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ policy: vi.fn(), verify: vi.fn() }));
vi.mock('../../data/financeEntitlements', () => ({
  getEffectiveAirportPolicy: api.policy,
  submitPassengerVerification: api.verify,
}));

const { default: BookingBenefitSection } = await import('./BookingBenefitSection');
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('BookingBenefitSection', () => {
  it('shows passenger-specific validation errors', () => {
    render(<BookingBenefitSection airportCode="HAN" adultsCount={1} childrenCount={1} />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('benefit-apply'));
    expect(screen.getByText('Nhập họ tên người lớn.')).toBeTruthy();
    expect(screen.getByText('CCCD cần 9–12 chữ số.')).toBeTruthy();
    expect(screen.getByText('Nhập họ tên trẻ em.')).toBeTruthy();
    expect(api.policy).not.toHaveBeenCalled();
  });

  it('uses the existing entitlement verification contract and renders preview', async () => {
    api.policy.mockResolvedValue({ policy: { id: 'policy-1' } });
    api.verify.mockResolvedValue({ verification: { id: 'verify-1' } });
    render(<BookingBenefitSection airportCode="HAN" adultsCount={1} childrenCount={1} />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByTestId('benefit-airline'), { target: { value: 'Vietnam Airlines' } });
    fireEvent.change(screen.getByTestId('adult-0-fullName'), { target: { value: 'Nguyen Van A' } });
    fireEvent.change(screen.getByTestId('adult-0-cccd'), { target: { value: '001234567890' } });
    fireEvent.change(screen.getByTestId('adult-0-flightCode'), { target: { value: 'vn 123' } });
    fireEvent.change(screen.getByTestId('adult-0-age'), { target: { value: '32' } });
    fireEvent.change(screen.getByTestId('adult-0-gender'), { target: { value: 'MALE' } });
    fireEvent.change(screen.getByTestId('child-0-fullName'), { target: { value: 'Nguyen Be B' } });
    fireEvent.change(screen.getByTestId('child-0-age'), { target: { value: '8' } });
    fireEvent.change(screen.getByTestId('child-0-gender'), { target: { value: 'FEMALE' } });
    fireEvent.click(screen.getByTestId('benefit-apply'));
    await waitFor(() => expect(api.verify).toHaveBeenCalledTimes(1));
    expect(api.policy.mock.calls[0][0]).toMatchObject({ airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY' });
    const payload = api.verify.mock.calls[0][0];
    expect(payload).toMatchObject({ policyVersionId: 'policy-1', status: 'REVIEW_REQUIRED', airportCode: 'HAN' });
    expect(payload.evidence).toMatchObject({ synthetic: true, flightCode: 'VN123', airline: 'Vietnam Airlines', age: 32, gender: 'MALE', identityProvided: true });
    expect(payload.evidence.cccd).toBeUndefined();
    expect(screen.getByTestId('benefit-preview').textContent).toContain('Nguyen Van A · VN123');
    expect(screen.getByTestId('benefit-preview').textContent).toContain('Nguyen Be B · 8 tuổi');
  });
});
