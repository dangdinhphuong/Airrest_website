// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  exchange: vi.fn(),
  signOut: vi.fn(async () => undefined),
  post: vi.fn(),
  setAuthToken: vi.fn(),
  setGuestToken: vi.fn(),
  readClaims: vi.fn(() => []),
  claimBooking: vi.fn(),
  removeClaim: vi.fn(),
}));
vi.mock('../lib/googleAuth', () => ({
  getSupabaseAuth: () => ({ auth: { exchangeCodeForSession: mocks.exchange } }),
  signOutGoogle: mocks.signOut,
}));
vi.mock('../lib/api', () => ({
  api: { post: mocks.post },
  setAuthToken: mocks.setAuthToken,
  setGuestToken: mocks.setGuestToken,
}));
vi.mock('../data/user', () => ({
  readGuestBookingClaims: mocks.readClaims,
  claimGuestBooking: mocks.claimBooking,
  removeGuestBookingClaim: mocks.removeClaim,
  takeBookingLogin: () => false,
  wantsBookingLogin: () => false,
  afterLoginPath: () => '/tai-khoan',
}));
import GoogleCallback from './GoogleCallback';

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/auth/callback');
});
afterEach(() => cleanup());

describe('Google OAuth callback', () => {
  it('handles user cancellation without calling Supabase or AIRREST', async () => {
    window.history.replaceState(null, '', '/auth/callback?error=access_denied');
    render(<GoogleCallback />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/hủy đăng nhập Google/);
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('rejects a missing authorization code', async () => {
    render(<GoogleCallback />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Thiếu mã xác thực/);
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('clears the provider session when AIRREST rejects the exchanged identity', async () => {
    mocks.exchange.mockResolvedValue({ data: { session: { access_token: 'supabase-token' } }, error: null });
    mocks.post.mockRejectedValueOnce(new Error('Identity rejected'));
    window.history.replaceState(null, '', '/auth/callback?code=valid');
    render(<GoogleCallback />);
    expect((await screen.findByRole('alert')).textContent).toContain('Identity rejected');
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.setGuestToken).not.toHaveBeenCalled();
  });

  it('reports an expired authorization code without creating an AIRREST session', async () => {
    mocks.exchange.mockResolvedValue({ data: { session: null }, error: new Error('Mã đã hết hạn') });
    window.history.replaceState(null, '', '/auth/callback?code=expired');
    render(<GoogleCallback />);
    expect((await screen.findByRole('alert')).textContent).toContain('Mã đã hết hạn');
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.setGuestToken).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('requires explicit AIRREST password linking for a duplicate email and preserves failed booking claims', async () => {
    mocks.exchange.mockResolvedValue({ data: { session: { access_token: 'supabase-token' } }, error: null });
    mocks.post.mockRejectedValueOnce(Object.assign(new Error('Existing email'), { code: 'GOOGLE_LINK_REQUIRED' }))
      .mockResolvedValueOnce({ token: 'airrest-passenger-token', user: { type: 'PASSENGER' } });
    const pending = { code: 'BK123', phone: '0912345678' };
    mocks.readClaims.mockReturnValue([pending]);
    mocks.claimBooking.mockRejectedValue(new Error('Try again'));
    window.history.replaceState(null, '', '/auth/callback?code=valid');
    render(<GoogleCallback />);

    await screen.findByText(/Email này đã đăng ký AIRREST/);
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập AIRREST/), { target: { value: 'existing' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu AIRREST/), { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác minh và liên kết Google/ }));

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    expect(mocks.post).toHaveBeenNthCalledWith(2, '/api/v1/auth/passenger/google/link',
      { accessToken: 'supabase-token', username: 'existing', password: 'password' }, { auth: false });
    await waitFor(() => expect(mocks.setGuestToken).toHaveBeenCalledWith('airrest-passenger-token'));
    expect(mocks.claimBooking).toHaveBeenCalledWith(pending.code, pending.phone);
    expect(mocks.removeClaim).not.toHaveBeenCalled();
    expect((await screen.findByRole('button', { name: /Thử liên kết đơn đặt phòng/ }))).toBeTruthy();
  });
});
