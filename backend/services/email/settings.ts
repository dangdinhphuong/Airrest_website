import { z } from 'zod';
import { db } from '../../database/pg';
import { encryptJson, decryptJson } from '../../lib/crypto';
import { env } from '../../config/env';
import { AppError } from '../../lib/errors';

export const emailSettingsSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(253).regex(/^[a-zA-Z0-9.-]+$/),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(2048).optional(),
  from: z.string().trim().email().max(254),
  fromName: z.string().trim().min(1).max(100).regex(/^[^\r\n]+$/),
});
type Input = z.infer<typeof emailSettingsSchema>;
export type EmailSettings = Omit<Input, 'password'> & { password: string };

export async function readEmailSettings(): Promise<EmailSettings | undefined> {
  const row = (await db.query<{ settingsEnc: string }>('SELECT settings_enc FROM email_settings WHERE id = 1')).rows[0];
  return row ? decryptJson<EmailSettings>(row.settingsEnc) : undefined;
}

export function publicEmailSettings(settings?: EmailSettings) {
  if (!settings) return { source: env.SMTP_URL ? 'environment' : 'none', enabled: !!env.SMTP_URL, hasPassword: false };
  const { password, ...safe } = settings;
  return { ...safe, source: 'admin', hasPassword: !!password };
}

export async function saveEmailSettings(input: Input) {
  const previous = await readEmailSettings();
  const password = input.password ?? previous?.password;
  if (!password) throw new AppError(422, 'SMTP_PASSWORD_REQUIRED', 'Nhập mật khẩu SMTP khi cấu hình lần đầu.');
  const settings = { ...input, password };
  await db.query('INSERT INTO email_settings (id, settings_enc) VALUES (1,$1) ON CONFLICT (id) DO UPDATE SET settings_enc = EXCLUDED.settings_enc, updated_at = now()', [encryptJson(settings)]);
  return publicEmailSettings(settings);
}
