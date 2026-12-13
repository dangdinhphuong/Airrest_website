import { Router } from 'express';
import { authenticate, denyPassenger } from '../../middleware/auth';
import { accountsRouter } from './accounts.router';
import { rolesRouter } from './roles.router';
import { adminBookingsRouter } from './bookings.router';
import { adminSupportRouter } from './support.router';
import { adminFlightsRouter } from './flights.router';
import { adminDashboardRouter } from './dashboard.router';
import { adminHotelsRouter } from './hotels.router';
import { adminBusinessesRouter } from './businesses.router';
import { auditRouter } from './audit.router';
import { configsRouter } from './configs.router';
import { mediaRouter } from './media.router';
import { adminPaymentsRouter } from './payments.router';
import { emailRouter } from './email.router';

// Cổng Admin: authenticate một lần ở đây; quyền kiểm ở từng route (requirePermission).
// Thêm nhóm API Admin mới: tạo file *.router.ts trong thư mục này rồi thêm 1 dòng use() bên dưới.
export const adminRouter = Router();
adminRouter.use(authenticate, denyPassenger);
adminRouter.use(auditRouter);
adminRouter.use(configsRouter);
adminRouter.use(emailRouter);
adminRouter.use(rolesRouter);
adminRouter.use(accountsRouter);
adminRouter.use(adminHotelsRouter);
adminRouter.use(adminBusinessesRouter);
adminRouter.use(adminPaymentsRouter);
adminRouter.use(mediaRouter);
adminRouter.use(adminBookingsRouter);
adminRouter.use(adminSupportRouter);
adminRouter.use(adminFlightsRouter);
adminRouter.use(adminDashboardRouter);
