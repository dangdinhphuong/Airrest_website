import React, { useEffect, useRef, useState } from 'react';
import { api, setAuthToken, setGuestToken } from '../lib/api';
import { getSupabaseAuth, signOutGoogle } from '../lib/googleAuth';
import { claimGuestBooking, readGuestBookingClaims, removeGuestBookingClaim } from '../data/user';
import { takeBookingLogin, wantsBookingLogin } from '../data/user';
import { RequiredMark } from '../components/ui';

function callbackError(url) {
  const code = url.searchParams.get('error');
  if (!code) return null;
  return code === 'access_denied' ? 'Bạn đã hủy đăng nhập Google.' : 'Google không thể xác thực. Vui lòng thử lại.';
}

export default function GoogleCallback() {
  const [phase, setPhase] = useState('loading');
  const [message, setMessage] = useState('Đang xác minh tài khoản Google…');
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [accessToken, setAccessToken] = useState('');
  const [bookings, setBookings] = useState([]);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const finish = async (result) => {
    setAuthToken(null);
    setGuestToken(result.token);
    const failed = [];
    for (const item of readGuestBookingClaims()) {
      try {
        await claimGuestBooking(item.code, item.phone);
        removeGuestBookingClaim(item);
      } catch { failed.push(item); }
    }
    if (failed.length) {
      setBookings(failed);
      setMessage(`Đăng nhập thành công. ${failed.length} đơn đặt phòng cũ chưa liên kết được. Bạn có thể thử lại hoặc tự liên kết trong Tài khoản.`);
      setPhase('claim-error');
      return;
    }
    window.location.replace(takeBookingLogin() ? '/tai-khoan/don-dat-phong' : '/tai-khoan');
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function handle() {
      const url = new URL(window.location.href);
      const error = callbackError(url);
      if (error) { setMessage(error); setPhase('error'); return; }
      const code = url.searchParams.get('code');
      if (!code) { setMessage('Thiếu mã xác thực Google. Vui lòng đăng nhập lại.'); setPhase('error'); return; }
      // Clear the single-use authorization code from browser history.
      window.history.replaceState(null, '', '/auth/callback');
      try {
        const supabase = getSupabaseAuth();
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError || !data.session?.access_token) throw exchangeError || new Error('Không có phiên xác thực.');
        const token = data.session.access_token;
        setAccessToken(token);
        try {
          await finish(await api.post('/api/v1/auth/passenger/google', { accessToken: token }, { auth: false }));
        } catch (e) {
          if (e?.code === 'GOOGLE_LINK_REQUIRED') {
            setMessage('Email này đã đăng ký AIRREST. Nhập tài khoản và mật khẩu AIRREST để liên kết Google an toàn.');
            setPhase('link');
          } else {
            setAccessToken('');
            void signOutGoogle().catch(() => undefined);
            setMessage(e?.message || 'Không thể hoàn tất đăng nhập Google.');
            setPhase('error');
          }
        }
      } catch (e) {
        setMessage(e?.message || 'Đăng nhập Google thất bại.'); setPhase('error');
      }
    }
    void handle();
  }, []);

  const link = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api.post('/api/v1/auth/passenger/google/link', { accessToken, ...credentials }, { auth: false });
      await finish(result);
    } catch (e) { setMessage(e?.message || 'Liên kết thất bại.'); }
    finally { setBusy(false); }
  };

  const retryBooking = async () => {
    setBusy(true);
    const failed = [];
    for (const item of bookings) {
      try {
        await claimGuestBooking(item.code, item.phone);
        removeGuestBookingClaim(item);
      } catch { failed.push(item); }
    }
    setBookings(failed);
    if (!failed.length) {
      window.location.replace(takeBookingLogin() ? '/tai-khoan/don-dat-phong' : '/tai-khoan');
    } else {
      setMessage(`Còn ${failed.length} đơn chưa liên kết được. Bạn có thể vào Tài khoản và nhập lại mã đặt phòng cùng số điện thoại.`);
    }
    setBusy(false);
  };

  return (
    <main style={{ maxWidth: 440, margin: '12vh auto', padding: 24, borderRadius: 18, boxShadow: '0 8px 35px #0f172a18', fontFamily: 'system-ui' }}>
      <h1 style={{ fontSize: 24, color: '#062253' }}>AIRREST · Google</h1>
      <p role={phase !== 'loading' ? 'alert' : 'status'}>{message}</p>
      {phase === 'link' && (
        <form onSubmit={link} style={{ display: 'grid', gap: 14 }}>
          <label>Tên đăng nhập AIRREST<RequiredMark /> <input autoComplete="username" required value={credentials.username} onChange={(e) => setCredentials((v) => ({ ...v, username: e.target.value }))} style={{ display: 'block', width: '100%', padding: 10 }} /></label>
          <label>Mật khẩu AIRREST<RequiredMark /> <input type="password" autoComplete="current-password" required value={credentials.password} onChange={(e) => setCredentials((v) => ({ ...v, password: e.target.value }))} style={{ display: 'block', width: '100%', padding: 10 }} /></label>
          <button type="submit" disabled={busy}>Xác minh và liên kết Google</button>
        </form>
      )}
      {phase === 'claim-error' && <button type="button" disabled={busy} onClick={retryBooking}>Thử liên kết đơn đặt phòng</button>}
      {phase === 'claim-error' && <a href={wantsBookingLogin() ? '/tai-khoan/don-dat-phong' : '/tai-khoan'} onClick={takeBookingLogin} style={{ marginLeft: 12 }}>Vào tài khoản</a>}
      {(phase === 'error' || phase === 'link') && <p><a href="/dang-nhap">Quay lại đăng nhập</a></p>}
    </main>
  );
}
