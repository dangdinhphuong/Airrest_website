import { createClient } from '@supabase/supabase-js';

let instance;

export function getSupabaseAuth() {
  if (instance) return instance;
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Đăng nhập Google chưa được cấu hình. Vui lòng liên hệ AIRREST.');
  instance = createClient(url, key, {
    auth: { flowType: 'pkce', storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return instance;
}

export async function startGoogleLogin() {
  const { error } = await getSupabaseAuth().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  if (error) throw error;
}

export async function signOutGoogle() {
  if (!instance && (!import.meta.env.VITE_SUPABASE_URL || !(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY))) return;
  await getSupabaseAuth().auth.signOut({ scope: 'local' });
}
