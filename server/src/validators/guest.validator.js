import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid guest identifier');

const idDocumentInput = z
  .object({
    type: z.enum(['Passport', 'NationalID', 'DriversLicense', 'Other', '']).optional(),
    number: z.string().trim().max(40).optional(),
    country: z.string().trim().max(80).optional(),
    expiryDate: z.union([z.string(), z.date(), z.null()]).optional(),
  })
  .optional();

const preferencesInput = z
  .object({
    bedType: z.string().trim().max(60).optional(),
    floorPreference: z.string().trim().max(60).optional(),
    pillowType: z.string().trim().max(60).optional(),
    quietRoom: z.boolean().optional(),
    smoking: z.boolean().optional(),
    language: z.string().trim().max(60).optional(),
    dietary: z.array(z.string().trim()).optional(),
    occasions: z.array(z.string().trim()).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .optional();

export const listGuestsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    sort: z.string().trim().optional(),
    search: z.string().trim().optional(),
    filter: z.enum(['all', 'vip', 'corporate', 'repeat', 'flagged', '']).optional(),
    tag: z.string().trim().optional(),
    vip: z.enum(['true', 'false']).optional(),
    doNotRent: z.enum(['true', 'false']).optional(),
  }),
};

export const guestIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const createGuestSchema = {
  body: z.object({
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Last name is required').max(80),
    email: z
      .union([z.string().trim().email('Valid email is required').toLowerCase(), z.literal('')])
      .optional(),
    phone: z.string().trim().max(30).optional().default(''),
    nationality: z.string().trim().max(80).optional().default(''),
    dateOfBirth: z.union([z.string(), z.date(), z.null()]).optional(),
    idDocument: idDocumentInput,
    preferences: preferencesInput,
    tags: z.array(z.string().trim().min(1)).optional().default([]),
    isVip: z.boolean().optional().default(false),
    vipTier: z.enum(['None', 'Silver', 'Gold', 'Platinum', 'Patron']).optional().default('None'),
  }),
};

export const updateGuestSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    email: z
      .union([z.string().trim().email('Valid email is required').toLowerCase(), z.literal('')])
      .optional(),
    phone: z.string().trim().max(30).optional(),
    nationality: z.string().trim().max(80).optional(),
    dateOfBirth: z.union([z.string(), z.date(), z.null()]).optional(),
    idDocument: idDocumentInput,
    preferences: preferencesInput,
    tags: z.array(z.string().trim().min(1)).optional(),
    isVip: z.boolean().optional(),
    vipTier: z.enum(['None', 'Silver', 'Gold', 'Platinum', 'Patron']).optional(),
    doNotRent: z.boolean().optional(),
    doNotRentReason: z.string().trim().max(500).optional(),
  }),
};

export const addNoteSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    note: z.string().trim().min(1, 'Note cannot be empty').max(1000),
  }),
};

export const revealIdSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    reason: z.string().trim().min(5, 'Please provide a reason (at least 5 characters)').max(300),
  }),
};

export const mergeGuestsSchema = {
  body: z.object({
    targetId: objectId,
    sourceId: objectId,
    previewOnly: z.boolean().optional().default(false),
    reason: z.string().trim().max(300).optional().default(''),
  }),
};
