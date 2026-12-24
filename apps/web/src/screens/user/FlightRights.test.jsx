// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ createClaim: vi.fn(), listAirports: vi.fn() }));
vi.mock('../../data/user', () => ({ ...api, describeApiError: (e) => e.message }));
vi.mock('../../state/store', () => ({ useApp: () => ({ state: { user: null }, dispatch: vi.fn() }) }));

const { default: FlightRights } = await import('./FlightRights');
const flight = { code: 'VN218', flightDate: '2026-12-24', origin: 'HAN', dest: 'SGN', status: 'delayed', delayMinutes: 400, cause: 'AIRLINE', distanceKm: 1160, schedTime: '23:20', newTime: '06:00', updatedAt: '23:05' };

beforeEach(() => { api.listAirports.mockResolvedValue([{ iata: 'HAN' }, { iata: 'SGN' }]); api.createClaim.mockResolvedValue({ code: 'SP-ABCD1234' }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('FlightRights', () => {
  it('hiện số giờ trễ, mốc đã tới, mức bồi thường và liên hệ hãng', async () => {
    render(<FlightRights flight={flight} />);
    expect(screen.getByTestId('delay-total').textContent).toContain('6 giờ 40 phút');
    expect(screen.getAllByText('Đã tới mốc')).toHaveLength(5);
    expect((await screen.findByTestId('compensation')).textContent).toContain('440.000đ');
    fireEvent.click(screen.getByRole('button', { name: /Liên hệ hãng/ }));
    expect(screen.getByTestId('airline-contact').textContent).toContain('1900 1100');
  });

  it('gửi hồ sơ: bắt chọn đề nghị, gửi đúng dữ liệu, hiện mã', async () => {
    render(<FlightRights flight={flight} />);
    fireEvent.click(screen.getByTestId('claim-open'));
    const form = screen.getByTestId('claim-form');
    const set = (name, value) => { form.querySelector(`[name="${name}"]`).value = value; };
    set('fullName', 'Nguyễn Văn A'); set('phone', '0912345678'); set('pnr', 'ABC123');
    fireEvent.submit(form);
    expect(screen.getByRole('alert').textContent).toContain('ít nhất một đề nghị');
    fireEvent.click(screen.getByLabelText('Hoàn vé'));
    fireEvent.click(form.querySelector('[name="consent"]'));
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByTestId('claim-sent').textContent).toContain('SP-ABCD1234'));
    expect(api.createClaim).toHaveBeenCalledWith(expect.objectContaining({ flightCode: 'VN218', flightDate: '2026-12-24', requests: ['REFUND'], consent: true }));
  });

  it('chuyến đúng giờ: không có nút yêu cầu quyền lợi', () => {
    render(<FlightRights flight={{ ...flight, status: 'ontime' }} />);
    expect(screen.queryByTestId('claim-open')).toBeNull();
  });
});
