import { Router } from 'express';
import { PERM } from '../../../config/permissions';
import { requirePermission } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { emailSettingsSchema, publicEmailSettings, readEmailSettings, saveEmailSettings } from '../../../services/email/settings';
import { verifyEmailTransport } from '../../../services/email/transport';
import { AppError } from '../../../lib/errors';
import { z } from 'zod';

export const emailRouter = Router();
emailRouter.get('/email-settings', requirePermission(PERM.ADMIN_CONFIG_WRITE), async (_req, res) => {
  res.json(publicEmailSettings(await readEmailSettings()));
});
emailRouter.put('/email-settings', requirePermission(PERM.ADMIN_CONFIG_WRITE), validate({ body: emailSettingsSchema }), async (req, res) => {
  res.json(await saveEmailSettings(req.valid.body as z.infer<typeof emailSettingsSchema>));
});
emailRouter.post('/email-settings/verify', requirePermission(PERM.ADMIN_CONFIG_WRITE), async (_req, res) => {
  try { await verifyEmailTransport(); }
  catch { throw new AppError(422, 'SMTP_VERIFY_FAILED', 'Không kết nối hoặc xác thực được SMTP. Kiểm tra cấu hình đã lưu.'); }
  res.json({ ok: true });
});
