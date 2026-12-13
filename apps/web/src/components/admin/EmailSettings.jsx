import React, { useEffect, useState } from 'react';
import { adminApi } from '../../data/admin';
import { FormField } from '../ui';
import { LoadView, useLoad, useRun } from './kit';

const defaults = { enabled: false, host: '', port: 465, secure: true, user: '', password: '', from: '', fromName: 'AIRREST' };
export default function EmailSettings() {
  const r = useLoad('/email-settings');
  const { run, busy, node } = useRun();
  const [form, setForm] = useState(defaults);
  useEffect(() => {
    if (!r.data) return;
    const { source, hasPassword, ...saved } = r.data;
    setForm({ ...defaults, ...saved, password: '' });
  }, [r.data]);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const save = async (e) => {
    e.preventDefault();
    const { password, ...values } = form;
    const result = await run(() => adminApi.put('/email-settings', { ...values, ...(password && { password }) }), 'Đã lưu cấu hình email.');
    if (result.ok) { set('password', ''); await r.reload(); }
  };
  const fields = [
    ['host', 'Máy chủ SMTP', 'text'], ['port', 'Cổng SMTP', 'number'],
    ['user', 'Tài khoản SMTP', 'text'], ['password', 'Mật khẩu SMTP / mật khẩu ứng dụng', 'password'],
    ['from', 'Địa chỉ email gửi', 'email'], ['fromName', 'Tên người gửi', 'text'],
  ];
  return (
    <section className="card tw:mb-5" data-testid="email-settings">
      <div className="card-head"><h3>Cấu hình gửi email</h3></div>
      <div className="tw:p-4">
        <LoadView r={r}>{data => (
          <form onSubmit={save}>
            {node}
            <p className="muted">Nguồn cấu hình: {({ admin: 'Quản trị', environment: 'Biến môi trường', none: 'Chưa cấu hình' })[data.source]}</p>
            <label className="tw:flex tw:items-center tw:gap-2 tw:mb-3"><input type="checkbox" checked={form.enabled} onChange={e => set('enabled', e.target.checked)} /> Bật gửi email giao dịch</label>
            <div className="grid-2">
              {fields.map(([key, label, type]) => (
                <FormField key={key} id={`smtp-${key}`} label={label} hint={key === 'password' && data.hasPassword ? 'Để trống để giữ mật khẩu đã lưu.' : undefined}>
                  <input id={`smtp-${key}`} type={type} value={form[key]} onChange={e => set(key, type === 'number' ? Number(e.target.value) : e.target.value)} required={key !== 'password' || !data.hasPassword} min={type === 'number' ? 1 : undefined} max={type === 'number' ? 65535 : undefined} autoComplete={key === 'password' ? 'new-password' : 'off'} />
                </FormField>
              ))}
            </div>
            <label className="tw:flex tw:items-center tw:gap-2 tw:my-3"><input type="checkbox" checked={form.secure} onChange={e => set('secure', e.target.checked)} /> TLS trực tiếp (thường cổng 465). Bỏ chọn để dùng STARTTLS (thường cổng 587).</label>
            <div className="row-actions">
              <button className="btn btn-primary" disabled={busy || r.loading}>Lưu cấu hình</button>
              <button type="button" className="btn" disabled={busy || r.loading || !data.enabled} onClick={() => run(() => adminApi.post('/email-settings/verify', {}), 'Kết nối và xác thực SMTP thành công.')}>Kiểm tra kết nối đã lưu</button>
            </div>
          </form>
        )}</LoadView>
      </div>
    </section>
  );
}
