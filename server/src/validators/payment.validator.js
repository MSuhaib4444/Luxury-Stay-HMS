import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const intentIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const createPaymentIntentSchema = {
  body: z.object({
    bookingId: objectId,
    mode: z.enum(['deposit', 'full']).optional().default('deposit'),
    method: z.enum(['Card', 'PayAtHotel', 'Cash', 'BankTransfer', 'CorporateAccount']).optional(),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  }),
};

export const confirmPaymentIntentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    method: z.enum(['Card', 'PayAtHotel']).optional().default('Card'),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
    cardholderName: z.string().trim().max(120).optional(),
    cardNumber: z.string().trim().max(32).optional(),
    expMonth: z.coerce.number().int().optional(),
    expYear: z.coerce.number().int().optional(),
    cvc: z.string().trim().max(6).optional(),
    billingEmail: z.string().trim().email().or(z.literal('')).optional(),
    threeDSCode: z.string().trim().max(12).optional(),
  }),
};

export const refundPaymentIntentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    amountMinor: z.coerce.number().int().min(1).optional(),
    reason: z.string().trim().min(2, 'Refund reason is required').max(300),
  }),
};
