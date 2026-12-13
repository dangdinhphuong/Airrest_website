import { z } from 'zod';
import { env } from '../../../config/env';
import type { Db } from '../../../database/pg';
import type { BookingDoc } from '../../../database/types';
import { enqueueEmail } from '../outbox';

const date = (value: Date | string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);

export async function enqueuePaidBooking(tx: Db, booking: BookingDoc, amount: number) {
  const recipient = z.string().trim().email().max(254).safeParse(booking.guest.email);
  if (!recipient.success) return;
  const text = [
    `Xin chào ${booking.guest.fullName},`,
    'AIRREST xác nhận bạn đã thanh toán và đặt phòng thành công.',
    `Mã đặt phòng: ${booking.code}`,
    `Khách sạn: ${booking.hotelSnapshot.name}`,
    `Nhận phòng: ${date(booking.stay.from)}`,
    `Trả phòng: ${date(booking.stay.to)}`,
    `Số khách: ${booking.guest.count}`,
    'Phòng đã đặt:',
    ...booking.lines.map(line => `- ${line.roomTypeName} × ${line.qty}${line.kind === 'HOURLY' && line.startsAt && line.endsAt ? ` (${date(line.startsAt)} – ${date(line.endsAt)})` : ''}`),
    `Số tiền đã thanh toán: ${money(amount)}`,
    `Đăng nhập để xem đơn đặt phòng: ${new URL('/tai-khoan/don-dat-phong', env.PUBLIC_WEB_URL)}`,
    'Cảm ơn bạn đã sử dụng AIRREST.',
  ].join('\n');
  await enqueueEmail({ to: recipient.data, toName: booking.guest.fullName.slice(0, 200), template: 'booking-paid', subject: `AIRREST – Xác nhận đặt phòng ${booking.code}`, text, bookingId: booking.id, dedupeKey: `booking-paid:${booking.id}` }, tx);
}
