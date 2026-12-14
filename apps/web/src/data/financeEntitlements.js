import { api } from '../lib/api';

const ROOT = '/api/v1/finance/entitlements';
const enc = encodeURIComponent;

export function getEffectiveAirportPolicy({ legalEntityId, airportCode, policyCode, at }) {
  const q = new URLSearchParams({
    legalEntityId,
    airportCode,
    policyCode,
    at: at instanceof Date ? at.toISOString() : at,
  });
  return api.get(`${ROOT}/effective-policy?${q.toString()}`);
}

export const submitPassengerVerification = (body) => api.post(`${ROOT}/verifications`, body);
export const getPassengerVerification = (id) => api.get(`${ROOT}/verifications/${enc(id)}`);
export const createSubsidyReservation = (body) => api.post(`${ROOT}/reservations`, body);
export const getSubsidyReservation = (id) => api.get(`${ROOT}/reservations/${enc(id)}`);
