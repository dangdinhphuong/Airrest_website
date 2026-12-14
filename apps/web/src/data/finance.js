// Công nợ & dòng tiền: scope 'admin' | 'hotel' | 'payer' -> /api/v1/<scope>/finance/*. Quyền kiểm ở máy chủ; số liệu hiển thị đúng như máy chủ trả.
import { newIdempotencyKey } from '@airrest/api-client';
import { api } from '../lib/api';

const B = (scope) => `/api/v1/${scope}/finance`;
export const getSummary = (scope) => api.get(`${B(scope)}/summary`);
// payer: /receivables; admin/hotel: /debts.
export const listDebts = (scope, query) => api.get(`${B(scope)}/${scope === 'payer' ? 'receivables' : 'debts'}`, { query });
export const getTrace = (scope, bookingId) => api.get(`${B(scope)}/bookings/${encodeURIComponent(bookingId)}/trace`);
export const listCollections = (scope, query) => api.get(`${B(scope)}/direct-collections`, { query });
export const decideCollection = (id, action, note) => api.post(`${B('admin')}/direct-collections/${encodeURIComponent(id)}/${action}`, note ? { note } : {}, { idempotencyKey: newIdempotencyKey() });
export const reportCollection = (body) => api.post(`${B('hotel')}/direct-collections`, body, { idempotencyKey: newIdempotencyKey() });
