// Gọi API chính sách ưu đãi sân bay. scope 'admin' -> /api/v1/admin/subsidy-policies, 'payer' -> /api/v1/payer/subsidy-policies. Quyền kiểm ở máy chủ.
import { api } from '../lib/api';
import { adminApi } from './admin';

const base = (scope) => (scope === 'payer' ? '/api/v1/payer/subsidy-policies' : '/api/v1/admin/subsidy-policies');

export const listSubsidyPolicies = async (scope = 'admin') => (await api.get(base(scope))).items || [];
export const createSubsidyPolicy = (body, scope = 'admin') => api.post(base(scope), body);
export const listPolicyAirports = async (scope = 'admin') => (await api.get(`${base(scope)}/airports`)).items || [];
// Trả null khi đơn chưa có ưu đãi (chỉ admin).
export const getBookingSubsidy = async (bookingId) => (await adminApi.get(`/subsidy-policies/bookings/${encodeURIComponent(bookingId)}`)).subsidy ?? null;
