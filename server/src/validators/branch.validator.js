import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid branch identifier');

const addressSchema = z.object({
  line1: z.string().trim().min(1, 'Street address is required'),
  line2: z.string().trim().optional().default(''),
  city: z.string().trim().min(1, 'City is required'),
  state: z.string().trim().optional().default(''),
  postalCode: z.string().trim().optional().default(''),
  country: z.string().trim().min(1, 'Country is required'),
});

const coordinatesSchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).nullable().optional(),
    lng: z.coerce.number().min(-180).max(180).nullable().optional(),
  })
  .optional();

const galleryItemSchema = z.object({
  url: z.string().trim().min(1),
  alt: z.string().trim().optional().default(''),
  isPrimary: z.boolean().optional().default(false),
});

export const branchIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const listBranchesQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().trim().optional(),
    status: z.enum(['Active', 'Inactive', 'OpeningSoon', '']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
  }),
};

export const createBranchSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Branch name is required').max(120),
    slug: z.string().trim().optional(),
    code: z.string().trim().min(2, 'Branch code is required').max(16).toUpperCase(),
    timezone: z.string().trim().min(2).default('UTC'),
    currency: z.string().trim().length(3, '3-letter currency code required').toUpperCase(),
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    phone: z.string().trim().min(5, 'Phone is required'),
    address: addressSchema,
    coordinates: coordinatesSchema,
    starRating: z.coerce.number().int().min(1).max(5).optional().default(5),
    description: z.string().trim().max(2000).optional().default(''),
    gallery: z.array(galleryItemSchema).optional().default([]),
    facilities: z.array(z.string().trim().min(1)).optional().default([]),
    checkInTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
      .optional()
      .default('14:00'),
    checkOutTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
      .optional()
      .default('12:00'),
    status: z.enum(['Active', 'Inactive', 'OpeningSoon']).optional().default('Active'),
    isActive: z.boolean().optional().default(true),
  }),
};

export const updateBranchSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    slug: z.string().trim().min(2).optional(),
    code: z.string().trim().min(2).max(16).toUpperCase().optional(),
    timezone: z.string().trim().min(2).optional(),
    currency: z.string().trim().length(3).toUpperCase().optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    phone: z.string().trim().min(5).optional(),
    address: addressSchema.partial().optional(),
    coordinates: coordinatesSchema,
    starRating: z.coerce.number().int().min(1).max(5).optional(),
    description: z.string().trim().max(2000).optional(),
    gallery: z.array(galleryItemSchema).optional(),
    facilities: z.array(z.string().trim().min(1)).optional(),
    checkInTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
      .optional(),
    checkOutTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
      .optional(),
    status: z.enum(['Active', 'Inactive', 'OpeningSoon']).optional(),
    isActive: z.boolean().optional(),
  }),
};
