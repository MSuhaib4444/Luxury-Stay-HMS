import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const idParamSchema = {
  params: z.object({ id: objectId }),
};

export const updateSettingsSchema = {
  body: z
    .object({
      scope: z.enum(['global', 'branch']).default('global'),
      branchId: objectId.nullable().optional(),
      entries: z
        .array(
          z.object({
            key: z.string().trim().min(1),
            value: z.unknown(),
          })
        )
        .optional(),
      values: z.record(z.string(), z.unknown()).optional(),
    })
    .refine(
      (b) =>
        (Array.isArray(b.entries) && b.entries.length > 0) ||
        (b.values && Object.keys(b.values).length > 0),
      {
        message: 'At least one setting value is required',
        path: ['values'],
      }
    ),
};

export const deleteOverrideSchema = {
  params: z.object({ key: z.string().trim().min(1) }),
  query: z.object({ branchId: objectId.optional() }),
};

export const createTaxRuleSchema = {
  body: z.object({
    branch: objectId.optional(),
    name: z.string().trim().min(1, 'Tax name is required').max(100),
    code: z.string().trim().min(1, 'Tax code is required').max(20).toUpperCase(),
    ratePercent: z.coerce
      .number()
      .min(0, 'Rate cannot be negative')
      .max(100, 'Rate cannot exceed 100%'),
    appliesTo: z
      .array(z.enum(['Room', 'Service']))
      .min(1, 'Select at least one category')
      .default(['Room', 'Service']),
    isInclusive: z.boolean().optional().default(false),
    isCompound: z.boolean().optional().default(false),
    isActive: z.boolean().optional().default(true),
  }),
};

export const updateTaxRuleSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    code: z.string().trim().min(1).max(20).toUpperCase().optional(),
    ratePercent: z.coerce.number().min(0).max(100).optional(),
    appliesTo: z
      .array(z.enum(['Room', 'Service']))
      .min(1)
      .optional(),
    isInclusive: z.boolean().optional(),
    isCompound: z.boolean().optional(),
    isActive: z.boolean().optional(),
  }),
};

export const createServiceChargeSchema = {
  body: z.object({
    branch: objectId.optional(),
    name: z.string().trim().min(1, 'Name is required').max(100),
    ratePercent: z.coerce.number().min(0).max(100).default(0),
    flatMinor: z.coerce.number().int().min(0).optional().default(0),
    appliesTo: z
      .array(z.enum(['Room', 'Service']))
      .min(1)
      .default(['Room']),
    isActive: z.boolean().optional().default(true),
  }),
};

export const updateServiceChargeSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    ratePercent: z.coerce.number().min(0).max(100).optional(),
    flatMinor: z.coerce.number().int().min(0).optional(),
    appliesTo: z
      .array(z.enum(['Room', 'Service']))
      .min(1)
      .optional(),
    isActive: z.boolean().optional(),
  }),
};

const policyTierSchema = z.object({
  hoursBeforeCheckIn: z.coerce.number().int().min(0),
  penaltyType: z.enum(['None', 'Percent', 'FirstNight', 'FlatMinor']),
  penaltyValue: z.coerce.number().min(0).default(0),
});

export const createPolicySchema = {
  body: z.object({
    branch: objectId.optional(),
    name: z.string().trim().min(2, 'Policy name is required').max(120),
    type: z.enum([
      'Cancellation',
      'Deposit',
      'NoShow',
      'LateCheckout',
      'EarlyCheckin',
      'ChildAndPet',
    ]),
    freeCancelHours: z.coerce.number().int().min(0).optional().default(48),
    penaltyType: z
      .enum(['None', 'Percent', 'FirstNight', 'FlatMinor'])
      .optional()
      .default('FirstNight'),
    penaltyValue: z.coerce.number().min(0).optional().default(100),
    tiers: z.array(policyTierSchema).optional().default([]),
    depositPercent: z.coerce.number().min(0).max(100).optional().default(0),
    feeMinor: z.coerce.number().int().min(0).optional().default(0),
    graceHours: z.coerce.number().int().min(0).optional().default(0),
    childFreeAge: z.coerce.number().int().min(0).max(18).optional().default(12),
    petsAllowed: z.boolean().optional().default(false),
    petFeeMinor: z.coerce.number().int().min(0).optional().default(0),
    description: z.string().trim().max(500).optional().default(''),
    isDefault: z.boolean().optional().default(false),
  }),
};

export const updatePolicySchema = {
  params: z.object({ id: objectId }),
  body: createPolicySchema.body.partial(),
};

export const masterCategoryParamSchema = {
  params: z.object({
    category: z.enum([
      'amenities',
      'id_types',
      'nationalities',
      'departments',
      'payment_methods',
      'service_categories',
    ]),
  }),
};

export const masterItemParamSchema = {
  params: z.object({
    category: z.enum([
      'amenities',
      'id_types',
      'nationalities',
      'departments',
      'payment_methods',
      'service_categories',
    ]),
    id: objectId,
  }),
};

export const createMasterItemSchema = {
  params: masterCategoryParamSchema.params,
  body: z.object({
    branch: objectId.nullable().optional(),
    name: z.string().trim().min(1, 'Name is required').max(80),
    code: z.string().trim().max(40).optional(),
    icon: z.string().trim().max(40).optional().default('Sparkles'),
    amenityCategory: z
      .enum(['Room', 'Bath', 'Wellness', 'Tech', 'Dining'])
      .optional()
      .default('Room'),
    sortOrder: z.coerce.number().int().min(0).optional().default(0),
    isActive: z.boolean().optional().default(true),
  }),
};

export const updateMasterItemSchema = {
  params: masterItemParamSchema.params,
  body: z.object({
    name: z.string().trim().min(1).max(80).optional(),
    code: z.string().trim().max(40).optional(),
    icon: z.string().trim().max(40).optional(),
    amenityCategory: z.enum(['Room', 'Bath', 'Wellness', 'Tech', 'Dining']).optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
  }),
};
