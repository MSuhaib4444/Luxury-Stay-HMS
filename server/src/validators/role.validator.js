import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid role identifier');

export const roleIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const createRoleSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60),
    description: z.string().trim().max(300).optional().default(''),
    permissions: z.array(z.string().trim().min(1)).default([]),
  }),
};

export const updateRoleSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(2).max(60).optional(),
    description: z.string().trim().max(300).optional(),
    permissions: z.array(z.string().trim().min(1)).optional(),
  }),
};
