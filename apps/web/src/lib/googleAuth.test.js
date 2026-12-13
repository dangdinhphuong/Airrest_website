// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  oauth: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));
import { startGoogleLogin, signOutGoogle } from './googleAuth';

describe('Supabase OAuth PKCE client', () => {
  it('uses Google and the current origin callback with session-only token storage', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key-for-test');
    mocks.createClient.mockReturnValue({ auth: { signInWithOAuth: mocks.oauth, signOut: mocks.signOut } });
    mocks.oauth.mockResolvedValue({ error: null });
    mocks.signOut.mockResolvedValue({ error: null });
    await startGoogleLogin();
    expect(mocks.createClient).toHaveBeenCalledWith('https://example.supabase.co', 'public-key-for-test',
      { auth: { flowType: 'pkce', storage: window.sessionStorage, persistSession: true,
        autoRefreshToken: true, detectSessionInUrl: false } });
    expect(mocks.oauth).toHaveBeenCalledWith({
      provider: 'google', options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    await signOutGoogle();
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    vi.unstubAllEnvs();
  });
});
