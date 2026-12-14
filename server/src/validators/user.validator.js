import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const listUsersQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    sort: z.string().trim().optional(),
    search: z.string().trim().optional(),
    role: z.string().trim().optional(),
    status: z.enum(['Active', 'Inactive', 'Locked', 'Pending', '']).optional(),
    branch: z.string().trim().optional(),
    includeGuests: z.enum(['true', 'false']).optional(),
  }),
};

export const userIdParamSchema = {
  params: z.object({
    id: objectId,
  }),
};

export const createUserSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Last name is required').max(80),
    phone: z.string().trim().max(30).optional().default(''),
    jobTitle: z.string().trim().max(80).optional().default(''),
    avatarUrl: z.string().trim().max(500).optional().default(''),
    roleId: objectId,
    branches: z.array(objectId).optional().default([]),
  }),
};

export const updateUserSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    phone: z.string().trim().max(30).optional(),
    jobTitle: z.string().trim().max(80).optional(),
    avatarUrl: z.string().trim().max(500).optional(),
    roleId: objectId.optional(),
    branches: z.array(objectId).optional(),
  }),
};

export const importCsvSchema = {
  body: z.object({
    csvText: z.string().min(1, 'CSV content is required'),
    dryRun: z.boolean().optional().default(false),
  }),
};
