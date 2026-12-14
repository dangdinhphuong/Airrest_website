import { Router } from 'express';
import { z } from 'zod';
import { PERM } from '../../../config/permissions';
import { AppError } from '../../../lib/errors';
import {
  createAirportSubsidyReservation,
  EntitlementNeutralError,
  findEffectiveAirportSubsidyPolicy,
  recordPassengerVerification,
} from '../../../services/finance/entitlement';
import { authenticate, requirePermission } from '../../middleware/auth';
import { validate } from '../../middleware/validate';

export const financeEntitlementsRouter = Router();

const read = [authenticate, requirePermission(PERM.ADMIN_PAYER_READ)];
const manage = [authenticate, requirePermission(PERM.ADMIN_PAYER_MANAGE)];
const uuid = z.string().uuid();
const airportCode = z.string().trim().regex(/^[A-Za-z0-9]{3,8}$/).transform((v) => v.toUpperCase());
const policyCode = z.string().trim().min(1).max(120);
const syntheticRef = z.string().trim().min(1).max(200).refine((v) => /^SYN[-_]/i.test(v), 'MVP local path only accepts synthetic passenger references');
const requestKey = z.string().trim().min(1).max(200);
const jsonObject = z.record(z.unknown()).default({});

function requireSynthetic(value: Record<string, unknown>, field: string): Record<string, unknown> {
  if (value.synthetic !== true) throw new AppError(422, 'SYNTHETIC_DATA_REQUIRED', `${field} must declare synthetic=true in local MVP mode`);
  return value;
}

async function entitlementCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (!(error instanceof EntitlementNeutralError)) throw error;
    const status = error.code === 'ENTITLEMENT_NOT_FOUND' ? 404
      : ['ENTITLEMENT_POLICY_MISMATCH', 'ENTITLEMENT_VERIFICATION_REQUIRED', 'ENTITLEMENT_CONFLICT'].includes(error.code) ? 409
        : 422;
    throw new AppError(status, error.code, error.message);
  }
}

const effectivePolicyQuery = z.object({
  legalEntityId: uuid,
  airportCode,
  policyCode,
  at: z.coerce.date(),
}).strict();

// Public (no login): the booking modal is used by guests. Only expose the minimal fields needed to reference
// the policy version; verificationRules / provenance stay internal.
financeEntitlementsRouter.get('/effective-policy', validate({ query: effectivePolicyQuery }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof effectivePolicyQuery>;
  const policy = await entitlementCall(() => findEffectiveAirportSubsidyPolicy(q));
  if (!policy) throw new AppError(404, 'ENTITLEMENT_POLICY_NOT_FOUND', 'No effective airport subsidy policy was found');
  res.json({ policy: { id: policy.id, versionNo: policy.versionNo } });
});

const verificationBody = z.object({
  legalEntityId: uuid,
  policyVersionId: uuid,
  passengerRef: syntheticRef,
  airportCode,
  status: z.enum(['VERIFIED', 'REJECTED', 'REVIEW_REQUIRED']),
  requestKey,
  verifiedAt: z.coerce.date(),
  evidence: jsonObject,
  provenance: jsonObject,
}).strict();

financeEntitlementsRouter.post('/verifications', ...manage, validate({ body: verificationBody }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof verificationBody>;
  const evidence = requireSynthetic(b.evidence, 'evidence');
  const provenance = requireSynthetic(b.provenance, 'provenance');
  const result = await entitlementCall(() => recordPassengerVerification({
    ...b,
    evidence,
    provenance,
    method: 'SYNTHETIC_DEMO_ASSERTION',
  }));
  res.status(result.duplicate ? 200 : 201).json({ verification: result });
});

const idParams = z.object({ id: uuid }).strict();

// The P3 service currently has no read contract for verification results.
// Keep the endpoint stable without bypassing the service through direct SQL.
financeEntitlementsRouter.get('/verifications/:id', ...read, validate({ params: idParams }), async () => {
  throw new AppError(501, 'ENTITLEMENT_READ_CONTRACT_UNAVAILABLE', 'Passenger verification read contract is not available in the current entitlement service');
});

const reservationBody = z.object({
  legalEntityId: uuid,
  policyVersionId: uuid,
  verificationResultId: uuid,
  passengerRef: syntheticRef,
  airportCode,
  reservationRef: z.string().trim().min(1).max(200),
  provenance: jsonObject,
}).strict();

financeEntitlementsRouter.post('/reservations', ...manage, validate({ body: reservationBody }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof reservationBody>;
  const provenance = requireSynthetic(b.provenance, 'provenance');
  const reservation = await entitlementCall(() => createAirportSubsidyReservation({ ...b, provenance }));
  res.status(201).json({ reservation });
});

// Reservation transitions remain outside this API until OQ-06 defines the business milestone.
financeEntitlementsRouter.get('/reservations/:id', ...read, validate({ params: idParams }), async () => {
  throw new AppError(501, 'ENTITLEMENT_READ_CONTRACT_UNAVAILABLE', 'Subsidy reservation read contract is not available in the current entitlement service');
});
