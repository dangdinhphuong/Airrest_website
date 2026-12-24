import { z } from 'zod';
import { lookupBody } from './bookings';
import { flightCodeSchema, flightDateSchema } from './flights';

export const CLAIM_REQUESTS = ['COMPENSATION', 'REFUND', 'CARE_REIMBURSEMENT', 'ACCOMMODATION'] as const;
export const CLAIM_STATUSES = ['RECEIVED', 'SENT_TO_AIRLINE', 'AIRLINE_REPLIED', 'COMPLETED', 'REJECTED'] as const;

export const createClaimBody = z.object({
  flightCode: flightCodeSchema,
  flightDate: flightDateSchema,
  fullName: z.string().trim().min(2).max(100),
  phone: lookupBody.shape.phone,
  email: z.string().email().max(200).optional(),
  pnr: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, 'Mã đặt chỗ gồm 6 chữ và số'),
  requests: z.array(z.enum(CLAIM_REQUESTS)).min(1).max(CLAIM_REQUESTS.length).transform((a) => [...new Set(a)]),
  note: z.string().trim().max(1000).optional(),
  consent: z.literal(true),
});
export type CreateClaimBody = z.infer<typeof createClaimBody>;

export const claimStatusBody = z.object({
  status: z.enum(['SENT_TO_AIRLINE', 'AIRLINE_REPLIED', 'COMPLETED', 'REJECTED']),
  message: z.string().trim().max(1000).optional(), // gửi kèm cho khách
});
export type ClaimStatusBody = z.infer<typeof claimStatusBody>;
