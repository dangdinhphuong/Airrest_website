import { Router } from 'express';
import { PERM } from '../../../config/permissions';
import { signGuestToken, type AuthContext } from '../../../lib/jwt';
import { authenticate, optionalPassenger, requirePermission } from '../../middleware/auth';
import { idempotent } from '../../middleware/idempotency';
import { groupLookupRateLimit, strictRateLimit } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';
import {
  bookingQuoteBody,
  createBookingBody,
  eventsQuery,
  groupLookupBody,
  idParams,
  lookupByCodeBody,
  rejectBookingBody,
  cancelBookingBody,
  noShowBookingBody,
  staffListQuery,
  type BookingQuoteBody,
  type CreateBookingBody,
  type EventsQuery,
  type GroupLookupBody,
  type LookupByCodeBody,
  type RejectBookingBody,
  type CancelBookingBody,
  type NoShowBookingBody,
  type StaffListQuery,
} from '@airrest/validation';
import { guestHotel, guestShuttleState, loadGuestShuttles } from '../../../services/shuttle/guestView';
import { groupLookup } from '../../../services/delay/groupLookup';
import { listBookingEvents } from '../../../services/bookings/bookingEvents';
import { startBookingPayment } from '../../../services/payments/payments.service';
import { hotelScope } from '../../../services/scope';
import { cancelBookingByHotel, confirmBooking, rejectBooking } from '../../../services/bookings/decisions';
import { syncSepayPayment } from '../../../services/payments/payments.service';
import { checkIn, checkOut, createBooking, quoteBooking, getBookingDetail, getDecision, listHotelBookings, lookupBooking, markNoShow, toGuestView } from '../../../services/bookings/bookings.service';

// ---- Công khai (khách vãng lai, không cần tài khoản) ----
export const bookingsRouter = Router();

// FR-BKG-07/10/11: tạo đơn. Bắt buộc Idempotency-Key để bấm lặp/mạng chập không tạo đơn thứ hai.
// Có Bearer hợp lệ của tài khoản khách -> gắn đơn vào tài khoản đó (account_id); không thì vẫn đặt như khách vãng lai.
bookingsRouter.post('/', optionalPassenger, validate({ body: createBookingBody }), idempotent('booking.create'), async (req, res) => {
  const booking = await createBooking(req.valid.body as CreateBookingBody, String(req.id), req.auth?.accountType === 'PASSENGER' ? req.auth.sub : undefined);
  const view = { ...toGuestView(booking), hotel: await guestHotel(booking) };
  const shuttles = booking.shuttle.legCount > 0 ? { shuttles: await loadGuestShuttles(booking.id) } : {}; // xe đặt cùng đơn (giá từng chiều, passengers = guests)
  if (booking.payment.method === 'AT_HOTEL') return void res.status(201).json({ booking: view, ...shuttles });
  // Nếu tạo link SePay lỗi, đơn vẫn giữ chỗ (PENDING_PAYMENT); khách lấy lại link qua POST /api/v1/payments/link.
  const paymentLink = await startBookingPayment(booking.id, booking.code).catch((e: { code?: string }) => ({ error: e.code ?? 'PAYMENT_UNAVAILABLE' }));
  res.status(201).json({ booking: view, ...shuttles, paymentLink });
});

// Báo giá trước khi gửi yêu cầu (phòng + xe + phí dịch vụ + tổng), công khai, không ghi dữ liệu.
bookingsRouter.post('/quote', validate({ body: bookingQuoteBody }), async (req, res) => {
  res.json(await quoteBooking(req.valid.body as BookingQuoteBody));
});

// FR-BKG-08: tra cứu bằng Booking Code + SĐT. Trả thêm guestToken ngắn hạn để vào phòng Socket.io `booking:{code}`.
bookingsRouter.post('/lookup', strictRateLimit, validate({ body: lookupByCodeBody }), async (req, res) => {
  const { code, phone } = req.valid.body as LookupByCodeBody;
  let booking = await lookupBooking(code, phone);
  // Đơn SePay còn chờ thanh toán: hỏi SePay (IPN có thể chưa/không tới); đã trả thì đọc lại đơn.
  if (booking.status === 'PENDING_PAYMENT' && booking.payment.method === 'SEPAY' && (await syncSepayPayment(booking.id))) booking = await lookupBooking(code, phone);
  const decision = await getDecision(booking.id);
  if (!phone) { res.json({ booking: toGuestView(booking, decision) }); return; } // chỉ mã: xem thông tin đơn, không lộ xe/tài xế/guestToken
  const state = await guestShuttleState(booking);
  res.json({ booking: { ...toGuestView(booking, decision), hotel: state.hotel }, guestToken: signGuestToken(booking.code), ...state }); // + stage, shuttles, events (đã làm sạch)
});

// Tra cứu theo mã nhóm (luồng delay): mã nhóm + SĐT của một người trong nhóm. Sai mã hoặc SĐT -> cùng một 404.
bookingsRouter.post('/group-lookup', groupLookupRateLimit, validate({ body: groupLookupBody }), async (req, res) => {
  const { groupCode, phone } = req.valid.body as GroupLookupBody;
  res.json(await groupLookup(groupCode, phone));
});

// ---- Cổng khách sạn (cần đăng nhập + quyền, tự khóa theo hotelId trong token) ----
export const hotelBookingsRouter = Router();
hotelBookingsRouter.use(authenticate);

hotelBookingsRouter.get('/', requirePermission(PERM.BOOKING_READ), validate({ query: staffListQuery }), async (req, res) => {
  res.json(await listHotelBookings(req.auth as AuthContext, req.valid.query as StaffListQuery));
});

hotelBookingsRouter.get('/:id', requirePermission(PERM.BOOKING_READ), validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json(await getBookingDetail(hotelScope(req.auth as AuthContext), id));
});

// Nhật ký đơn (booking_events + lịch sử trạng thái ở trang đầu), phân trang con trỏ theo seq tăng dần.
hotelBookingsRouter.get('/:id/events', requirePermission(PERM.BOOKING_READ), validate({ params: idParams, query: eventsQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json(await listBookingEvents(hotelScope(req.auth as AuthContext), id, req.valid.query as EventsQuery));
});

hotelBookingsRouter.post(
  '/:id/check-in',
  requirePermission(PERM.BOOKING_CHECKIN),
  validate({ params: idParams }),
  async (req, res) => {
    const { id } = req.valid.params as { id: string };
    res.json({ booking: await checkIn(req.auth as AuthContext, id, String(req.id)) });
  },
);

// Check-out (CHECKED_IN -> CHECKED_OUT) và không đến (CONFIRMED đã tới/qua ngày nhận phòng giờ VN -> NO_SHOW). Cùng quyền booking:checkin.
hotelBookingsRouter.post('/:id/check-out', requirePermission(PERM.BOOKING_CHECKIN), validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ booking: await checkOut(req.auth as AuthContext, id, String(req.id)) });
});

hotelBookingsRouter.post('/:id/no-show', requirePermission(PERM.BOOKING_CHECKIN), validate({ params: idParams, body: noShowBookingBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  const { reason } = req.valid.body as NoShowBookingBody;
  res.json({ booking: await markNoShow(req.auth as AuthContext, id, reason, String(req.id)) });
});

// Khách sạn (hoặc admin có booking:decide + hotel:scope:all) xác nhận / từ chối đơn chờ. Từ chối bắt buộc lý do, kèm tối đa 3 gợi ý.
hotelBookingsRouter.post('/:id/confirm', requirePermission(PERM.BOOKING_DECIDE), validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ booking: await confirmBooking(req.auth as AuthContext, id, String(req.id)) });
});

hotelBookingsRouter.post('/:id/reject', requirePermission(PERM.BOOKING_DECIDE), validate({ params: idParams, body: rejectBookingBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  const { reason } = req.valid.body as RejectBookingBody;
  res.json(await rejectBooking(req.auth as AuthContext, id, { reason }, String(req.id)));
});

hotelBookingsRouter.post('/:id/cancel', requirePermission(PERM.BOOKING_DECIDE), validate({ params: idParams, body: cancelBookingBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  const { reason } = req.valid.body as CancelBookingBody;
  res.json({ booking: await cancelBookingByHotel(req.auth as AuthContext, id, reason, String(req.id)) });
});
