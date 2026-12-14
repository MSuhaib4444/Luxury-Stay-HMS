import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const guestIdParamSchema = {
  params: z.object({ guestId: objectId }),
};

export const tierIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const redeemPointsSchema = {
  body: z.object({
    redemptionType: z.enum(['BillDiscount', 'UpgradeRequest']),
    points: z.coerce.number().int().min(100, 'Minimum 100 points required').max(1_000_000),
    bookingId: objectId,
    requestedRoomTypeId: objectId.optional(),
    notes: z.string().trim().max(300).optional().default(''),
  }),
};

export const adjustPointsSchema = {
  params: z.object({ guestId: objectId }),
  body: z.object({
    pointsDelta: z.coerce
      .number()
      .int()
      .refine((v) => v !== 0, 'Adjustment points cannot be zero'),
    reason: z.string().trim().min(3, 'Adjustment reason is required').max(300),
  }),
};

export const updateTierSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(2).max(60).optional(),
    minPoints: z.coerce.number().int().min(0).optional(),
    minNights: z.coerce.number().int().min(0).optional(),
    minSpendMinor: z.coerce.number().int().min(0).optional(),
    pointsMultiplier: z.coerce.number().min(1).max(10).optional(),
    discountPercent: z.coerce.number().min(0).max(50).optional(),
    lateCheckoutHours: z.coerce.number().min(0).max(12).optional(),
    upgradePriority: z.coerce.number().int().min(0).max(10).optional(),
    perks: z.array(z.string().trim().min(1).max(200)).optional(),
    isActive: z.boolean().optional(),
  }),
};
