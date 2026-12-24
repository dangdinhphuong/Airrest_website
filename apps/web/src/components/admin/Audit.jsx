import React, { useState } from 'react';
import { Notice } from '../Common';
import { DataTable, PageHeader } from '../ui';
import { Filters, UUID_RE, cols, dt, pagedProps, usePaged } from './kit';

const ACTOR_TYPES = {
  GUEST: 'Khách vãng lai',
  USER: 'Người dùng',
  HOTEL: 'Nhân viên khách sạn',
  ADMIN: 'Quản trị viên',
  DRIVER: 'Tài xế',
  PASSENGER: 'Khách hàng',
  PAYER: 'Đơn vị chi trả',
  SYSTEM: 'Hệ thống',
};

const ACTION_LABELS = {
  'ACCOUNT.CREATE': 'Tạo tài khoản',
  'ACCOUNT.UPDATE': 'Cập nhật tài khoản',
  'ACCOUNT.RESET_PASSWORD': 'Đặt lại mật khẩu',
  'ACCOUNT.CHANGE_PASSWORD': 'Đổi mật khẩu tài khoản',
  'ACCOUNT.UPDATE_PROFILE': 'Cập nhật hồ sơ tài khoản',
  'BOOKING.CREATE': 'Tạo đơn đặt phòng',
  'BOOKING.CONFIRM': 'Xác nhận đặt phòng',
  'BOOKING.CHECKIN': 'Nhận phòng',
  'BOOKING.CHECKOUT': 'Trả phòng',
  'BOOKING.CANCEL': 'Hủy đặt phòng',
  'BOOKING.CHANGE': 'Đổi ngày đặt phòng',
  'BOOKING.REJECT': 'Từ chối đặt phòng',
  'BOOKING.EXPIRE': 'Đơn đặt phòng hết hạn',
  'BUSINESS.REGISTER': 'Đăng ký doanh nghiệp',
  'BUSINESS.APPROVE': 'Duyệt doanh nghiệp',
  'BUSINESS.REJECT': 'Từ chối doanh nghiệp',
  'CHANGE_REQUEST.CREATE': 'Tạo yêu cầu thay đổi',
  'CHANGE_REQUEST.APPROVE': 'Duyệt yêu cầu thay đổi',
  'CHANGE_REQUEST.REJECT': 'Từ chối yêu cầu thay đổi',
  'CONFIG.UPDATE': 'Cập nhật cấu hình',
  'DELAY.PAX_CONTACT_UPDATE': 'Cập nhật thông tin liên hệ khách',
  'DELAY_OFFER.CONFIRM': 'Xác nhận đề nghị lưu trú',
  'DELAY_OFFER.REJECT': 'Từ chối đề nghị lưu trú',
  'DELAY_OFFER.EXPIRE': 'Đề nghị lưu trú hết hạn',
  'DELAY_STAY.SHORTEN': 'Rút ngắn thời gian lưu trú',
  'DELAY_STAY.EXTEND': 'Gia hạn thời gian lưu trú',
  'FLIGHT.CREATE': 'Tạo chuyến bay',
  'FLIGHT.UPDATE': 'Cập nhật chuyến bay',
  'FLIGHT.DELETE': 'Xóa chuyến bay',
  'HOTEL.CREATE': 'Tạo khách sạn',
  'HOTEL.UPDATE': 'Cập nhật khách sạn',
  'HOTEL.SUBMIT': 'Gửi khách sạn duyệt',
  'HOTEL.APPROVE': 'Duyệt khách sạn',
  'HOTEL.REJECT': 'Từ chối khách sạn',
  'HOTEL.SUSPEND': 'Tạm ngưng khách sạn',
  'HOTEL.ACTIVATE': 'Kích hoạt khách sạn',
  'HOTEL.PAUSE': 'Tạm dừng hoạt động',
  'HOTEL.RESUME': 'Tiếp tục hoạt động',
  'HOTEL.PROFILE.UPDATE': 'Cập nhật hồ sơ khách sạn',
  'HOTEL.PAYOUT_ACCOUNT.CHANGE': 'Thay đổi tài khoản nhận tiền',
  'HOTEL.PAYOUT_ACCOUNT.REJECT': 'Từ chối đổi tài khoản nhận tiền',
  'HOTEL_ROLE.CREATE': 'Tạo vai trò khách sạn',
  'HOTEL_ROLE.UPDATE': 'Cập nhật vai trò khách sạn',
  'HOTEL_ROLE.DELETE': 'Xóa vai trò khách sạn',
  'HOTEL_STAFF.CREATE': 'Tạo tài khoản nhân viên khách sạn',
  'HOTEL_STAFF.UPDATE': 'Cập nhật tài khoản nhân viên khách sạn',
  'HOTEL_STAFF.RESET_PASSWORD': 'Đặt lại mật khẩu nhân viên khách sạn',
  'MEDIA.UPLOAD_URL': 'Tạo liên kết tải ảnh',
  'NOTIFICATION_SETTINGS.UPDATE': 'Cập nhật cài đặt thông báo',
  'PASSENGER.REGISTER': 'Đăng ký tài khoản khách',
  'PASSENGER.UPDATE_PROFILE': 'Cập nhật hồ sơ khách',
  'PASSENGER.CHANGE_PASSWORD': 'Đổi mật khẩu khách',
  'PAYMENT.SUCCEEDED': 'Thanh toán thành công',
  'PAYMENT.INITIATED': 'Khởi tạo thanh toán',
  'PAYMENT.PENDING': 'Thanh toán đang xử lý',
  'PAYMENT.FAILED': 'Thanh toán thất bại',
  'PAYMENT.EXPIRED': 'Thanh toán hết hạn',
  'PAYMENT.RECONCILE': 'Đối soát thanh toán',
  'REFUND.CREATE': 'Tạo yêu cầu hoàn tiền',
  'REFUND.DONE': 'Hoàn tiền hoàn tất',
  'REFUND.MARKED_DONE': 'Ghi nhận đã hoàn tiền',
  'REFUND.RETRY': 'Thử lại hoàn tiền',
  'ROLE.CREATE': 'Tạo vai trò',
  'ROLE.UPDATE': 'Cập nhật vai trò',
  'ROLE.DELETE': 'Xóa vai trò',
  'ROOM.CREATE': 'Tạo phòng',
  'ROOM.UPDATE': 'Cập nhật phòng',
  'ROOM.DELETE': 'Xóa phòng',
  'ROOM.BULK_CREATE': 'Tạo nhiều phòng',
  'ROOM_SERVICE.CREATE': 'Tạo dịch vụ phòng',
  'ROOM_SERVICE.UPDATE': 'Cập nhật dịch vụ phòng',
  'ROOM_SERVICE.DELETE': 'Xóa dịch vụ phòng',
  'ROOM_TYPE.CREATE': 'Tạo loại phòng',
  'ROOM_TYPE.UPDATE': 'Cập nhật loại phòng',
  'ROOM_TYPE.DELETE': 'Xóa loại phòng',
  'ROOM_TYPE.REACTIVATE': 'Kích hoạt lại loại phòng',
  'ROOM_TYPE.RETIRE': 'Ngừng sử dụng loại phòng',
  'ROOM_BLOCK.CREATE': 'Tạo lịch khóa phòng',
  'ROOM_BLOCK.RELEASE': 'Gỡ lịch khóa phòng',
  'FLOOR.CREATE': 'Tạo tầng',
  'FLOOR.UPDATE': 'Cập nhật tầng',
  'FLOOR.DELETE': 'Xóa tầng',
  'SUPPORT.CREATE': 'Tạo yêu cầu hỗ trợ',
  'SUPPORT.ATTACHMENT_URL': 'Tạo liên kết tải tệp hỗ trợ',
  'SUPPORT.ATTACHMENT_ADD': 'Thêm tệp hỗ trợ',
  'SUPPORT.REPLY': 'Trả lời yêu cầu hỗ trợ',
  'SUPPORT.NOTE': 'Thêm ghi chú hỗ trợ',
  'SUPPORT.STATUS': 'Cập nhật trạng thái yêu cầu hỗ trợ',
  'SUPPORT.ASSIGN': 'Phân công yêu cầu hỗ trợ',
  'CLAIM.CREATE': 'Gửi hồ sơ quyền lợi chuyến bay',
  'CLAIM.STATUS': 'Chuyển bước hồ sơ quyền lợi',
  'SHUTTLE.REQUEST': 'Tạo yêu cầu xe đưa đón',
  'SHUTTLE.DISPATCH': 'Điều phối xe đưa đón',
  'SHUTTLE.CANCEL': 'Hủy yêu cầu xe đưa đón',
  'SHUTTLE.ASSIGN': 'Phân công xe đưa đón',
  'SHUTTLE.COMPLETE': 'Hoàn tất yêu cầu xe đưa đón',
  'TRIP.ACCEPTED': 'Tài xế nhận chuyến',
  'TRIP.REJECTED': 'Tài xế từ chối chuyến',
  'TRIP.EN_ROUTE': 'Xe bắt đầu di chuyển',
  'TRIP.ARRIVED': 'Xe đã đến điểm đón',
  'TRIP.ONBOARD': 'Khách đã lên xe',
  'TRIP.DROPPED_OFF': 'Đã đưa khách đến nơi',
  'TRIP.CANCELLED': 'Đã hủy chuyến xe',
  'TRIP.REASSIGN': 'Điều xe lại',
  'TRIP.EXTERNAL_SET': 'Gán đơn vị xe bên ngoài',
  'TRIP.CANCEL': 'Hủy chuyến xe',
  'VEHICLE.CREATE': 'Tạo xe',
  'VEHICLE.UPDATE': 'Cập nhật xe',
  'VEHICLE.DEACTIVATE': 'Ngừng hoạt động xe',
  'VEHICLE.DELETE': 'Xóa xe',
  'DRIVER.CREATE': 'Tạo tài khoản tài xế',
  'DRIVER.UPDATE': 'Cập nhật tài khoản tài xế',
  'DRIVER.DEACTIVATE': 'Ngừng hoạt động tài xế',
  'DRIVER.DELETE': 'Xóa tài xế',
};

const FIELD_LABELS = {
  active: 'Trạng thái hoạt động',
  adminRole: 'Vai trò quản trị',
  amountVnd: 'Số tiền',
  amenities: 'Tiện nghi',
  approval: 'Thiết lập duyệt',
  base: 'Cơ sở tính phí',
  bps: 'Tỷ lệ (điểm cơ bản)',
  bookingCode: 'Mã đơn đặt phòng',
  cancellationTemplate: 'Gói hủy',
  children: 'Số trẻ em',
  code: 'Mã',
  contact: 'Thông tin liên hệ',
  description: 'Mô tả',
  dest: 'Sân bay đến',
  driverId: 'Mã tài xế',
  email: 'Email',
  effectiveAt: 'Thời gian hiệu lực',
  effectiveFrom: 'Thời điểm hiệu lực',
  fields: 'Các trường được cập nhật',
  flightDate: 'Ngày bay',
  from: 'Thời gian bắt đầu',
  fullName: 'Họ và tên',
  guests: 'Số khách',
  hotelId: 'Mã khách sạn',
  hotelIds: 'Các khách sạn',
  images: 'Ảnh',
  kind: 'Loại',
  label: 'Nhãn',
  maxKm: 'Quãng đường tối đa',
  name: 'Tên',
  nearDepartureHours: 'Ngưỡng sắp khởi hành',
  origin: 'Sân bay đi',
  ownerEmail: 'Email chủ khách sạn',
  passwordChanged: 'Mật khẩu đã thay đổi',
  paymentMethod: 'Phương thức thanh toán',
  permissions: 'Quyền',
  phone: 'Số điện thoại',
  passengers: 'Số hành khách',
  priceVnd: 'Giá xe',
  plate: 'Biển số xe',
  policy: 'Chính sách',
  preferences: 'Cấu hình cá nhân',
  provider: 'Đơn vị vận chuyển',
  reason: 'Lý do',
  reasonCode: 'Mã lý do',
  refundId: 'Mã hoàn tiền',
  refundVnd: 'Số tiền hoàn',
  requestId: 'Mã yêu cầu',
  roleId: 'Mã vai trò',
  roomNumbers: 'Số phòng',
  roomTypeId: 'Mã loại phòng',
  rooms: 'Phòng',
  number: 'Số phòng',
  floorId: 'Mã tầng',
  level: 'Tầng',
  totalRooms: 'Tổng số phòng',
  totalReduced: 'Số tiền giảm',
  externalSeats: 'Số chỗ xe bên ngoài',
  own: 'Xe của khách sạn',
  direction: 'Chiều xe',
  refunded: 'Đã hoàn tiền',
  count: 'Số lượng',
  qty: 'Số lượng',
  size: 'Dung lượng',
  contentType: 'Định dạng tệp',
  subject: 'Tiêu đề',
  taxCode: 'Mã số thuế',
  assigneeId: 'Mã người được giao',
  period: 'Kỳ đối soát',
  roomVnd: 'Tiền phòng',
  shuttleVnd: 'Tiền xe',
  keepVnd: 'Số tiền giữ lại',
  serviceFeeVnd: 'Phí dịch vụ',
  startsAt: 'Thời gian bắt đầu',
  endsAt: 'Thời gian kết thúc',
  hours: 'Số giờ',
  seats: 'Số chỗ',
  shareUrl: 'Liên kết theo dõi',
  status: 'Trạng thái',
  stay: 'Thời gian lưu trú',
  to: 'Thời gian kết thúc',
  totalVnd: 'Tổng tiền',
  type: 'Hình thức',
  value: 'Giá trị cấu hình',
  version: 'Phiên bản',
  vehicleId: 'Mã xe',
  webhook: 'Địa chỉ nhận thông báo',
};

const VALUE_LABELS = {
  ACTIVE: 'Đang hoạt động',
  ALL_NIGHTS: 'Tất cả các đêm',
  ACCEPTED: 'Đã nhận chuyến',
  ARRIVED: 'Đã đến điểm đón',
  BANK: 'Tài khoản ngân hàng',
  CANCELLED: 'Đã hủy',
  CHECKED_IN: 'Đã nhận phòng',
  CHECKED_OUT: 'Đã trả phòng',
  CONFIRMED: 'Đã xác nhận',
  DRAFT: 'Bản nháp',
  EXPIRED: 'Đã hết hạn',
  FAILED: 'Thất bại',
  FIRST_NIGHT: 'Đêm đầu tiên',
  FLEXIBLE: 'Linh hoạt',
  FINANCE: 'Kế toán quản trị',
  ADMIN: 'Quản trị viên',
  HOTEL: 'Khách sạn',
  OWN: 'Xe của khách sạn',
  EXTERNAL: 'Xe bên ngoài',
  EN_ROUTE: 'Đang di chuyển',
  DROPPED_OFF: 'Đã đưa khách đến nơi',
  DONE: 'Hoàn tất',
  NEEDS_EXTERNAL: 'Cần điều xe bên ngoài',
  OFFERED: 'Đang chờ tài xế nhận',
  ONBOARD: 'Khách đã lên xe',
  TO_HOTEL: 'Đón khách về khách sạn',
  TO_AIRPORT: 'Đưa khách ra sân bay',
  MOMO: 'Thanh toán MoMo',
  SEPAY: 'Thanh toán chuyển khoản',
  LOCKED: 'Đã khóa',
  NON_REFUNDABLE: 'Không hoàn tiền',
  OPS: 'Điều phối xe',
  PAID: 'Đã thanh toán',
  PENDING: 'Đang chờ',
  PENDING_APPROVAL: 'Chờ duyệt',
  PENDING_PAYMENT: 'Chờ thanh toán',
  REJECTED: 'Đã từ chối',
  STANDARD: 'Tiêu chuẩn',
  SUPPORT: 'Chăm sóc khách hàng',
  SUSPENDED: 'Đã tạm ngưng',
  SYSADMIN: 'Quản trị hệ thống',
  HOLD_EXPIRED: 'Hết thời gian giữ chỗ',
  HOTEL_REJECTED: 'Khách sạn từ chối',
  no_show: 'Khách vắng mặt',
  auto_expired: 'Tự động hết hạn',
};

const ACTION_VERBS = {
  ACCEPTED: 'Nhận chuyến xe',
  APPROVE: 'Duyệt',
  ACTIVATE: 'Kích hoạt',
  ARRIVED: 'Xe đến điểm đón',
  CANCEL: 'Hủy',
  CHANGE: 'Thay đổi',
  CHECKIN: 'Nhận phòng',
  CHECKOUT: 'Trả phòng',
  CONFIRM: 'Xác nhận',
  CREATE: 'Tạo',
  DELETE: 'Xóa',
  DROPPED_OFF: 'Đưa khách đến nơi',
  EN_ROUTE: 'Bắt đầu di chuyển',
  EXPIRE: 'Hết hạn',
  EXTEND: 'Gia hạn',
  ONBOARD: 'Đón khách lên xe',
  REASSIGN: 'Điều xe lại',
  REACTIVATE: 'Kích hoạt lại',
  RETIRE: 'Ngừng sử dụng',
  RELEASE: 'Gỡ',
  DEACTIVATE: 'Ngừng hoạt động',
  DISPATCH: 'Điều phối',
  ASSIGN: 'Phân công',
  COMPLETE: 'Hoàn tất',
  REQUEST: 'Tạo yêu cầu',
  SHORTEN: 'Rút ngắn',
  REJECT: 'Từ chối',
  REPLY: 'Trả lời',
  STATUS: 'Cập nhật trạng thái',
  NOTE: 'Thêm ghi chú',
  ATTACHMENT_ADD: 'Thêm tệp',
  ATTACHMENT_URL: 'Tạo liên kết tải tệp',
  BULK_CREATE: 'Tạo nhiều',
  SUSPEND: 'Tạm ngưng',
  UPDATE: 'Cập nhật',
  UPDATE_PROFILE: 'Cập nhật hồ sơ',
  CHANGE_PASSWORD: 'Đổi mật khẩu',
  RESET_PASSWORD: 'Đặt lại mật khẩu',
  UPLOAD_URL: 'Tạo liên kết tải ảnh',
  EXTERNAL_SET: 'Gán đơn vị bên ngoài',
  MARKED_DONE: 'Ghi nhận hoàn tất',
  RETRY: 'Thử lại',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
  EXPIRED: 'Hết hạn',
};

const ENTITY_LABELS = {
  ACCOUNT: 'tài khoản',
  BOOKING: 'đơn đặt phòng',
  BUSINESS: 'doanh nghiệp',
  CHANGE_REQUEST: 'yêu cầu thay đổi',
  CONFIG: 'cấu hình',
  DELAY_OFFER: 'đề nghị lưu trú',
  DELAY_STAY: 'thời gian lưu trú do trễ chuyến',
  DELAY_ROOM_OFFER: 'đề nghị lưu trú',
  DELAY_FLIGHT_PAX: 'hành khách chuyến bay trễ',
  DRIVER: 'tài xế',
  FLIGHT: 'chuyến bay',
  FLOOR: 'tầng',
  HOTEL: 'khách sạn',
  HOTEL_ROLE: 'vai trò khách sạn',
  HOTEL_STAFF: 'nhân viên khách sạn',
  MEDIA: 'tệp phương tiện',
  PAYMENT: 'thanh toán',
  PAYER_API_KEY: 'khóa truy cập đơn vị chi trả',
  PAYER_KEY: 'khóa truy cập đơn vị chi trả',
  PAYER_STATEMENT: 'bảng kê đối soát',
  HOTEL_PAYOUT: 'khoản chi trả khách sạn',
  REFUND: 'hoàn tiền',
  ROLE: 'vai trò',
  ROOM_SERVICE: 'dịch vụ phòng',
  ROOM: 'phòng',
  ROOM_BLOCK: 'lịch khóa phòng',
  ROOM_TYPE: 'loại phòng',
  SHUTTLE: 'xe đưa đón',
  SHUTTLE_TRIP: 'chuyến xe đưa đón',
  TRIP: 'chuyến xe',
  SUPPORT_TICKET: 'yêu cầu hỗ trợ',
  VEHICLE: 'xe',
};

function actionLabel(action) {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const parts = action.split('.');
  const verb = parts.pop();
  const subject = parts.map((part) => ENTITY_LABELS[part] || 'đối tượng').join(' ');
  return `${ACTION_VERBS[verb] || 'Thực hiện'} ${subject}`.trim();
}

function fieldLabel(path) {
  return path.split('.').map((part) => {
    if (/^\d+$/.test(part)) return `Mục ${Number(part) + 1}`;
    if (FIELD_LABELS[part]) return FIELD_LABELS[part];
    return 'Thông tin khác';
  }).join(' · ');
}

function flattenDetails(value, path = '', result = {}) {
  if (value === undefined) return result;
  if (value === null || value instanceof Date || typeof value !== 'object') {
    if (path) result[path] = value;
    return result;
  }
  if (Array.isArray(value)) {
    if (value.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
      value.forEach((item, index) => flattenDetails(item, path ? `${path}.${index}` : String(index), result));
    } else if (path) result[path] = value;
    return result;
  }
  const entries = Object.entries(value);
  if (!entries.length && path) result[path] = 'Không có dữ liệu';
  entries.forEach(([key, item]) => flattenDetails(item, path ? `${path}.${key}` : key, result));
  return result;
}

function localizedValue(value) {
  const text = String(value);
  return VALUE_LABELS[text] || (/^[A-Z0-9_]+$/.test(text) || /^[a-z0-9_]+$/.test(text) ? 'Giá trị hệ thống khác' : text);
}

function displayValue(value, path) {
  if (value === undefined) return '—';
  if (value === null || value === '') return 'Chưa thiết lập';
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (Array.isArray(value)) return value.length ? value.map(localizedValue).join(', ') : 'Không có';
  if (value instanceof Date) return dt(value);
  if (typeof value === 'number') {
    return /vnd|amount|price|fee|total/i.test(path)
      ? `${new Intl.NumberFormat('vi-VN').format(value)} đồng`
      : new Intl.NumberFormat('vi-VN').format(value);
  }
  if (typeof value === 'object') {
    return Object.entries(value).map(([key, item]) => `${fieldLabel(key)}: ${displayValue(item, key)}`).join('; ');
  }
  const text = String(value);
  if (/(At|Date|From|To)$/.test(path) && !Number.isNaN(Date.parse(text))) return dt(text);
  return localizedValue(text);
}

function auditChanges(record) {
  const before = flattenDetails(record.before);
  const after = flattenDetails(record.after);
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return paths
    .filter((path) => displayValue(before[path], path) !== displayValue(after[path], path))
    .map((path) => ({ path, before: before[path], after: after[path] }));
}

function AuditDetails({ record }) {
  const changes = auditChanges(record);
  return (
    <details className="tw:min-w-[280px]">
      <summary className="tw:cursor-pointer tw:font-semibold">Xem thay đổi</summary>
      <div className="tw:mt-2 tw:grid tw:gap-2">
        {record.reasonCode && <p className="tw:m-0"><strong>Lý do:</strong> {localizedValue(record.reasonCode)}</p>}
        {record.reasonNote && <p className="tw:m-0"><strong>Lý do:</strong> {record.reasonNote}</p>}
        {changes.length ? changes.map((change) => (
          <div className="tw:rounded-lg tw:border tw:border-slate-200 tw:p-2" key={change.path}>
            <strong>{fieldLabel(change.path)}</strong>
            <div><small className="muted">Trước:</small> {displayValue(change.before, change.path)}</div>
            <div><small className="muted">Sau:</small> {displayValue(change.after, change.path)}</div>
          </div>
        )) : !record.reasonCode && !record.reasonNote && (
          <p className="muted tw:m-0">Thao tác này không ghi dữ liệu trước hoặc sau.</p>
        )}
      </div>
    </details>
  );
}

function ActorCell({ actor }) {
  const actorType = ACTOR_TYPES[actor?.type] || 'Không rõ tài khoản';
  return (
    <div>
      <strong>{actor?.fullName || actor?.name || actorType}</strong>
      {actor?.id && <small className="muted tw:block" title={actor.id}>Mã {actor.id.slice(0, 8)}</small>}
    </div>
  );
}

function EntityCell({ entity }) {
  const type = String(entity?.type || '').toLocaleUpperCase('vi');
  const label = ENTITY_LABELS[type] || 'Đối tượng khác';
  const id = String(entity?.id || '');
  return <span>{label}{id && ` · ${id.slice(0, 8)}`}</span>;
}

export default function Audit() {
  const [q, setQ] = useState({});
  const [err, setErr] = useState('');
  const p = usePaged('/audit-logs', q);
  const apply = (o) => {
    const filters = { ...o };
    const bad = [['actorId', 'Người thực hiện'], ['hotelId', 'Mã khách sạn'], ['bookingId', 'Mã đơn']].find(([k]) => filters[k] && !UUID_RE.test(filters[k]));
    if (bad) { setErr(`${bad[1]} không đúng định dạng mã.`); return; }
    const localizedAction = Object.entries(ACTION_LABELS).find(([, label]) => label.toLocaleLowerCase('vi') === filters.action?.trim().toLocaleLowerCase('vi'));
    if (localizedAction) filters.action = localizedAction[0];
    setErr(''); setQ(filters);
  };
  return (
    <>
      <PageHeader title="Nhật ký" description="Chỉ đọc, mới nhất trước · Vai trò hiển thị theo hồ sơ tài khoản hiện tại" />
      <Filters fields={[['entityType', 'Loại đối tượng'], ['entityId', 'Mã đối tượng'], ['actorId', 'Người thực hiện (mã tài khoản)'], ['action', 'Hành động'], ['hotelId', 'Mã khách sạn'], ['bookingId', 'Mã đơn'], ['from', 'Từ ngày', 'date'], ['to', 'Đến ngày', 'date']]} onApply={apply} />
      {err && <Notice tone="error"><span data-testid="audit-filter-err">{err}</span></Notice>}
      <DataTable empty="Không có bản ghi nhật ký khớp bộ lọc." {...pagedProps(p)}
        columns={cols([
          ['Lúc', (record) => dt(record.ts)],
          ['Email', (record) => record.actor?.email || '—'],
          ['Họ tên', (record) => <ActorCell actor={record.actor} />],
          ['Vai trò', (record) => VALUE_LABELS[record.actor?.roleName] || record.actor?.roleName || ACTOR_TYPES[record.actor?.type] || '—'],
          ['Hành động', (record) => <strong>{actionLabel(record.action)}</strong>],
          ['Đối tượng', (record) => <EntityCell entity={record.entity} />],
          ['Lý do', (record) => record.reasonNote || (record.reasonCode && (VALUE_LABELS[record.reasonCode] || record.reasonCode)) || '—'],
          ['Chi tiết', (record) => (record.before || record.after || record.reasonCode || record.reasonNote) ? <AuditDetails record={record} /> : '—'],
        ])} />
    </>
  );
}
