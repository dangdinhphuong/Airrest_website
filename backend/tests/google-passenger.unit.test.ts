import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  config: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'publishable-test-key', LOG_LEVEL: 'silent' },
  dbQuery: vi.fn(),
  txQuery: vi.fn(),
}));

vi.mock('../config/env', () => ({ env: mock.config }));
vi.mock('../database/pg', () => ({
  db: { query: mock.dbQuery },
  withTransaction: async (fn: (tx: { query: typeof mock.txQuery }) => Promise<unknown>) => fn({ query: mock.txQuery }),
}));
vi.mock('../lib/password', () => ({
  hashPassword: async () => 'hashed-random-password',
  verifyPassword: vi.fn(async (password: string) => password === 'correct-password'),
}));
vi.mock('../lib/jwt', () => ({ signAccountToken: () => 'airrest-passenger-token' }));

import {
  claimBookingBody,
  claimVerifiedGuestBooking,
  exchangeGoogleSession,
  linkGoogleToPasswordAccount,
  verifyGoogleSession,
} from '../services/passengers/googleAuth.service';

const userId = 'd8423214-b884-43c4-a02d-68dc77cb4e46';
const accountId = '0983e196-84fa-4c91-bdae-c8c04b023a84';
const account = {
  id: accountId,
  type: 'PASSENGER',
  status: 'ACTIVE',
  username: 'existing-passenger',
  contactEmail: 'client@example.com',
  passwordHash: 'original-hash',
  fullName: 'Passenger',
  roleIds: [],
};
const supabaseUser = {
  id: userId,
  email: 'client@example.com',
  email_confirmed_at: '2026-12-12T00:00:00Z',
  user_metadata: { full_name: 'Google Client' },
  identities: [{ provider: 'google', identity_data: { email: 'client@example.com', email_verified: true } }],
};

function mockSupabase(overrides: Record<string, unknown> = {}, status = 200) {
  const fetch = vi.fn(async () => ({ ok: status === 200, status, json: async () => ({ ...supabaseUser, ...overrides }) }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

describe('Google passenger authentication security', () => {
  beforeEach(() => {
    mock.config.SUPABASE_URL = 'https://example.supabase.co';
    mock.config.SUPABASE_ANON_KEY = 'publishable-test-key';
    mock.dbQuery.mockReset();
    mock.txQuery.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('validates Supabase user identity with the public key and bearer token', async () => {
    const fetch = mockSupabase();
    await expect(verifyGoogleSession('supabase-access-token')).resolves.toMatchObject({ subject: userId, email: 'client@example.com' });
    expect(fetch).toHaveBeenCalledWith('https://example.supabase.co/auth/v1/user', expect.objectContaining({
      headers: { apikey: 'publishable-test-key', Authorization: 'Bearer supabase-access-token' },
    }));
  });

  it('rejects missing configuration, expired sessions and non-Google identities', async () => {
    mock.config.SUPABASE_ANON_KEY = '';
    await expect(verifyGoogleSession('expired')).rejects.toMatchObject({ code: 'GOOGLE_AUTH_UNCONFIGURED' });
    mock.config.SUPABASE_ANON_KEY = 'publishable-test-key';
    mockSupabase({}, 401);
    await expect(verifyGoogleSession('expired')).rejects.toMatchObject({ code: 'INVALID_GOOGLE_SESSION' });
    mockSupabase({ identities: [{ provider: 'email' }] });
    await expect(verifyGoogleSession('not-google')).rejects.toMatchObject({ code: 'GOOGLE_IDENTITY_UNVERIFIED' });
    mockSupabase({ email_confirmed_at: null });
    await expect(verifyGoogleSession('unverified')).rejects.toMatchObject({ code: 'GOOGLE_IDENTITY_UNVERIFIED' });
    mockSupabase({ identities: [{ provider: 'google', identity_data: { email: 'client@example.com', email_verified: false } }] });
    await expect(verifyGoogleSession('unverified-provider')).rejects.toMatchObject({ code: 'GOOGLE_IDENTITY_UNVERIFIED' });
  });

  it('creates exactly one passenger with no privileged roles on first exchange', async () => {
    mockSupabase();
    const sql: string[] = [];
    mock.txQuery.mockImplementation(async (statement: string, values?: unknown[]) => {
      sql.push(statement);
      if (statement.includes('SELECT a.* FROM passenger_oauth_identities')) return { rows: [] };
      if (statement.includes('SELECT id FROM accounts')) return { rows: [] };
      if (statement.includes('INSERT INTO accounts')) {
        expect(statement).toContain("'PASSENGER'");
        expect(statement).toContain("'{}'::uuid[]");
        expect(values?.[1]).toBe('client@example.com');
        return { rows: [{ ...account, username: 'google-new-account' }] };
      }
      return { rows: [], rowCount: 1 };
    });
    await expect(exchangeGoogleSession('supabase-access-token')).resolves.toMatchObject({
      token: 'airrest-passenger-token', user: { type: 'PASSENGER', permissions: [] },
    });
    expect(sql.filter((x) => x.includes('INSERT INTO accounts'))).toHaveLength(1);
    expect(sql.filter((x) => x.includes('INSERT INTO passenger_oauth_identities'))).toHaveLength(1);
  });

  it('reuses an existing linked passenger and rejects any staff mapping', async () => {
    mockSupabase();
    mock.txQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [account] });
    await expect(exchangeGoogleSession('token')).resolves.toMatchObject({ user: { id: accountId } });
    mock.txQuery.mockReset();
    mock.txQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ ...account, type: 'ADMIN' }] });
    await expect(exchangeGoogleSession('token')).rejects.toMatchObject({ code: 'ACCOUNT_INACTIVE' });
  });

  it('requires explicit linking for duplicate email without inserting an account', async () => {
    mockSupabase();
    mock.txQuery.mockImplementation(async (sql: string) => ({ rows: sql.includes('SELECT id FROM accounts') ? [{ id: accountId }] : [] }));
    await expect(exchangeGoogleSession('token')).rejects.toMatchObject({ code: 'GOOGLE_LINK_REQUIRED' });
    expect(mock.txQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO'))).toBe(false);
  });

  it('links only matching verified password and email, rechecking locked account state', async () => {
    mockSupabase();
    mock.dbQuery.mockResolvedValue({ rows: [account] });
    await expect(linkGoogleToPasswordAccount({ accessToken: 'token', username: 'existing-passenger', password: 'wrong' }))
      .rejects.toMatchObject({ code: 'INVALID_LINK_CREDENTIALS' });

    mock.txQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM accounts WHERE id')) return { rows: [{ ...account, status: 'LOCKED' }] };
      return { rows: [] };
    });
    await expect(linkGoogleToPasswordAccount({ accessToken: 'token', username: 'existing-passenger', password: 'correct-password' }))
      .rejects.toMatchObject({ code: 'INVALID_LINK_CREDENTIALS' });

    mock.txQuery.mockClear();
    mock.txQuery.mockImplementation(async (sql: string) => ({ rows: sql.includes('SELECT * FROM accounts WHERE id') ? [account] : [] }));
    await expect(linkGoogleToPasswordAccount({ accessToken: 'token', username: 'existing-passenger', password: 'correct-password' }))
      .resolves.toMatchObject({ user: { id: accountId, type: 'PASSENGER' } });
    expect(mock.txQuery.mock.calls.some(([sql]) => String(sql).includes('FOR UPDATE'))).toBe(true);
    expect(mock.txQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO passenger_oauth_identities'))).toBe(true);
  });

  it('claims only an unowned booking identified by code and exact guest phone', async () => {
    const input = claimBookingBody.parse({ code: ' ar-abcd1234 ', phone: '0912345678' });
    expect(input).toEqual({ code: 'AR-ABCD1234', phone: '+84912345678' });
    expect(claimBookingBody.safeParse({ code: 'AR-ABCD1234', phone: 'invalid' }).success).toBe(false);
    mock.dbQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'booking-id' }] });
    await expect(claimVerifiedGuestBooking(accountId, input))
      .resolves.toEqual({ claimed: true });
    expect(mock.dbQuery.mock.calls[0]?.[1]).toEqual([accountId, 'AR-ABCD1234', '+84912345678']);
    expect(mock.dbQuery.mock.calls[0]?.[0]).toContain('account_id IS NULL');
    mock.dbQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] }).mockResolvedValueOnce({ rows: [{ accountId: 'other-account' }] });
    await expect(claimVerifiedGuestBooking(accountId, input))
      .rejects.toMatchObject({ code: 'BOOKING_OWNED' });
  });
});
