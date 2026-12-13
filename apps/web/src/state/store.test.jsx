// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(async () => undefined),
  setAuthToken: vi.fn(), setGuestToken: vi.fn(), setOnUnauthorized: vi.fn(),
  fetchMe: vi.fn(),
}));
vi.mock('../lib/googleAuth', () => ({ signOutGoogle: mocks.signOut }));
vi.mock('../lib/api', () => ({
  getGuestToken: () => null, hasStaffToken: () => false,
  setAuthToken: mocks.setAuthToken, setGuestToken: mocks.setGuestToken,
  setOnUnauthorized: mocks.setOnUnauthorized,
}));
vi.mock('../data/user', () => ({ fetchMe: mocks.fetchMe }));
vi.mock('../data/auth', () => ({ restoreStaff: vi.fn() }));
import { AppProvider, useApp } from './store';

function Probe() {
  const { state, dispatch } = useApp();
  return <><span>{state.user?.id ?? 'signed-out'}</span><button onClick={() => dispatch({ type: 'userLogin', user: { id: 'passenger' } })}>Login</button><button onClick={() => dispatch({ type: 'logout' })}>Logout</button></>;
}

beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, '', '/'); });
afterEach(cleanup);

describe('AIRREST session cleanup', () => {
  it('clears both token slots and the Google session when an authenticated API returns 401', () => {
    render(<AppProvider><Probe /></AppProvider>);
    act(() => screen.getByText('Login').click());
    expect(screen.getByText('passenger')).toBeTruthy();
    mocks.setAuthToken.mockClear();
    mocks.setGuestToken.mockClear();
    const unauthorized = mocks.setOnUnauthorized.mock.calls[0][0];
    act(() => unauthorized());
    expect(screen.getByText('signed-out')).toBeTruthy();
    expect(mocks.setAuthToken).toHaveBeenCalledWith(null);
    expect(mocks.setGuestToken).toHaveBeenCalledWith(null);
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it('signs out the Google session on explicit logout', () => {
    render(<AppProvider><Probe /></AppProvider>);
    act(() => screen.getByText('Login').click());
    act(() => screen.getByText('Logout').click());
    expect(screen.getByText('signed-out')).toBeTruthy();
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.setGuestToken).toHaveBeenCalledWith(null);
  });
});
