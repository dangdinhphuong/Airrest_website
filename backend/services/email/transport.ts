import nodemailer from 'nodemailer';
import { env } from '../../config/env';
import { readEmailSettings } from './settings';

export interface MailMessage { to: string; toName?: string; subject: string; text: string; html?: string }
/** disabled=true: không thể gửi thật (production thiếu SMTP_URL) -> processOutbox không nhận thư, thư giữ nguyên PENDING. */
export interface MailTransport { send(m: MailMessage): Promise<void>; disabled?: boolean }

/** Che email để ghi log: "nguyenvan@gmail.com" -> "n***@gmail.com". */
export const maskEmail = (e: string) => e.replace(/^(.).*@/, '$1***@');

async function configuredTransport() {
  const settings = await readEmailSettings();
  if (settings) {
    if (!settings.enabled) return undefined;
    return {
      transport: nodemailer.createTransport({ host: settings.host, port: settings.port, secure: settings.secure, requireTLS: !settings.secure, auth: { user: settings.user, pass: settings.password }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 }),
      from: { name: settings.fromName, address: settings.from },
    };
  }
  if (!env.SMTP_URL) return undefined;
  return { transport: nodemailer.createTransport(env.SMTP_URL), from: env.EMAIL_FROM };
}

export async function verifyEmailTransport() {
  const config = await configuredTransport();
  if (!config) throw new Error('SMTP chưa bật');
  await config.transport.verify();
}

export async function getTransport(): Promise<MailTransport> {
  const config = await configuredTransport();
  if (!config) return { disabled: true, async send() { throw new Error('SMTP chưa cấu hình hoặc đã tắt'); } };
  return {
    async send(m) {
      await config.transport.sendMail({ from: config.from, to: m.toName ? { name: m.toName, address: m.to } : m.to, subject: m.subject, text: m.text, html: m.html });
    },
  };
}
