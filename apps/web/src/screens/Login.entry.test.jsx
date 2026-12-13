// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

let appState = { session: null, loginAs: null };
vi.mock('../data/auth', () => ({ loginStaff: vi.fn(), logoutStaff: () => {} }));
vi.mock('../state/store', () => ({ useApp: () => ({ state: appState, dispatch: vi.fn() }) }));
vi.mock('../lib/api', () => ({ describeError: (e) => e.message, setAuthToken: () => {}, setGuestToken: () => {} }));
const googleLogin = vi.hoisted(() => vi.fn());
vi.mock('../lib/googleAuth', () => ({ startGoogleLogin: googleLogin, signOutGoogle: vi.fn() }));
vi.mock('../data/user', () => ({ FULLNAME_MAX: 100, PASSWORD_MIN: 8, USERNAME_MAX: 50, describeAuthError: () => '', loginPassenger: vi.fn(), registerPassenger: vi.fn(), validEmail: () => true }));
import Login from './Login';

afterEach(() => { cleanup(); appState = { session: null, loginAs: null }; googleLogin.mockReset(); });

describe('màn đăng nhập: tab mặc định', () => {
  it('vào từ Cổng quản trị & đối tác (loginAs = admin) thì mở sẵn tab Nhân sự', () => {
    appState = { session: null, loginAs: 'admin' };
    render(<Login />);
    expect(screen.getByTestId('staff-email')).toBeTruthy();
  });
  it('vào bình thường thì mở tab Hành khách', () => {
    render(<Login />);
    expect(screen.queryByTestId('staff-email')).toBeNull();
  });
});

describe('Passenger Google entry points', () => {
  it('starts Google OAuth on both passenger login and registration', async () => {
    googleLogin.mockRejectedValue(new Error('OAuth unavailable'));
    render(<Login />);
    fireEvent.click(screen.getByTestId('google-auth'));
    await waitFor(() => expect(googleLogin).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('login-error').textContent).toBe('OAuth unavailable'));
    fireEvent.click(screen.getByTestId('tab-register'));
    fireEvent.click(screen.getByTestId('google-auth'));
    await waitFor(() => expect(googleLogin).toHaveBeenCalledTimes(2));
  });

  it('does not offer Google login in the staff area', () => {
    render(<Login />);
    fireEvent.click(screen.getByText('Nhân sự'));
    expect(screen.queryByTestId('google-auth')).toBeNull();
  });
});
