import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const bookingIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const folioIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const invoiceIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const listPortalStaysSchema = {
  query: z.object({
    filter: z.enum(['upcoming', 'current', 'past', 'all']).optional().default('all'),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  }),
};

export const preCheckInSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    estimatedArrivalTime: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour arrival time format'),
    preferences: z
      .object({
        bedType: z.string().trim().max(40).optional().default(''),
        floorPreference: z.string().trim().max(40).optional().default(''),
        pillowType: z.string().trim().max(40).optional().default(''),
        quietRoom: z.boolean().optional().default(false),
        dietary: z.string().trim().max(200).optional().default(''),
        notes: z.string().trim().max(500).optional().default(''),
      })
      .optional()
      .default({}),
    idType: z.enum(['Passport', 'NationalID', 'DriversLicense', 'Other']),
    idNumber: z.string().trim().min(4, 'Enter valid ID / passport number').max(60),
    idCountry: z.string().trim().max(80).optional().default(''),
    idExpiryDate: z.string().trim().optional().or(z.literal('')),
    documentUrl: z.string().trim().max(400).optional().default(''),
    registrationAcknowledged: z
      .boolean()
      .refine((v) => v === true, 'You must sign and accept the digital registration card'),
    signedName: z.string().trim().min(2, 'Enter your full legal signature name').max(120),
  }),
};

export const createFolioPaymentIntentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  }),
};

export const updatePortalProfileSchema = {
  body: z.object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    phone: z.string().trim().max(40).optional(),
    nationality: z.string().trim().max(80).optional(),
    dateOfBirth: z.string().trim().optional().or(z.literal('')).or(z.null()),
    preferences: z
      .object({
        bedType: z.string().trim().max(40).optional(),
        floorPreference: z.string().trim().max(40).optional(),
        dietary: z.string().trim().max(200).optional(),
        pillowType: z.string().trim().max(40).optional(),
        quietRoom: z.boolean().optional(),
        smoking: z.boolean().optional(),
        language: z.string().trim().max(30).optional(),
        occasions: z.string().trim().max(200).optional(),
        notes: z.string().trim().max(500).optional(),
      })
      .optional(),
    consents: z
      .object({
        marketingEmail: z.boolean().optional(),
        smsUpdates: z.boolean().optional(),
      })
      .optional(),
  }),
};

export const updatePortalConsentsSchema = {
  body: z.object({
    MarketingEmail: z.boolean().optional(),
    SmsAlerts: z.boolean().optional(),
    LoyaltyProfiling: z.boolean().optional(),
    DataProcessing: z.boolean().optional(),
  }),
};

export const exportPortalPrivacySchema = {
  query: z.object({
    format: z.enum(['json', 'pdf']).optional().default('json'),
  }),
};

export const createDataRequestSchema = {
  body: z.object({
    type: z.enum(['Export', 'Rectification', 'Erasure']),
    notes: z.string().trim().max(1000).optional().default(''),
    correctionFields: z
      .object({
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().min(1).max(80).optional(),
        phone: z.string().trim().max(40).optional(),
        nationality: z.string().trim().max(80).optional(),
      })
      .optional(),
  }),
};
