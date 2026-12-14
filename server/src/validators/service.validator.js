import { z } from 'zod';
import {
  SERVICE_CATEGORIES,
  SERVICE_DEPARTMENTS,
  SERVICE_REQUEST_STATUSES,
  TRANSPORT_STATUSES,
} from '../models/constants.js';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const jsonOrValue = (schema) =>
  z.preprocess((v) => {
    if (typeof v === 'string' && v.trim()) {
      try {
        return JSON.parse(v);
      } catch {
        return v;
      }
    }
    return v;
  }, schema);

const boolInput = z.union([
  z.boolean(),
  z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1'),
]);

export const listCatalogQuerySchema = {
  query: z.object({
    branchId: objectIdString.optional(),
    category: z.enum(SERVICE_CATEGORIES).optional(),
    department: z.enum(SERVICE_DEPARTMENTS).optional(),
    dietary: z.string().trim().optional(),
    activeOnly: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(100).optional(),
  }),
};

export const createCatalogItemSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    name: z.string().trim().min(2).max(120),
    category: z.enum(SERVICE_CATEGORIES),
    department: z.enum(SERVICE_DEPARTMENTS).optional(),
    description: z.string().trim().max(1000).optional(),
    priceMinor: z.coerce.number().int().min(0),
    taxable: boolInput.optional(),
    taxTreatment: z.enum(['Taxable', 'TaxExempt', 'TaxInclusive']).optional(),
    prepMinutes: z.coerce.number().int().min(0).max(480).optional(),
    imageUrl: z.string().trim().max(500).optional(),
    dietaryTags: jsonOrValue(z.array(z.string().trim())).optional(),
    availability: jsonOrValue(
      z.object({
        alwaysAvailable: z.boolean().optional(),
        startTime: z
          .string()
          .regex(/^\d{2}:\d{2}$/)
          .optional(),
        endTime: z
          .string()
          .regex(/^\d{2}:\d{2}$/)
          .optional(),
        daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
      })
    ).optional(),
    sortOrder: z.coerce.number().int().optional(),
    isAvailable: boolInput.optional(),
    isActive: boolInput.optional(),
  }),
};

export const updateCatalogItemSchema = {
  params: z.object({ itemId: objectIdString }),
  body: createCatalogItemSchema.body.partial(),
};

export const reorderCatalogSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    orderedIds: z.array(objectIdString).min(1),
  }),
};

export const listRequestsQuerySchema = {
  query: z.object({
    branchId: objectIdString.optional(),
    department: z.enum(SERVICE_DEPARTMENTS).optional(),
    category: z.enum(SERVICE_CATEGORIES).optional(),
    status: z.string().trim().optional(),
    bookingId: objectIdString.optional(),
    roomId: objectIdString.optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
};

export const createRequestSchema = {
  body: z.object({
    bookingId: objectIdString.optional().nullable(),
    roomId: objectIdString.optional().nullable(),
    category: z.enum(SERVICE_CATEGORIES).optional(),
    department: z.enum(SERVICE_DEPARTMENTS).optional(),
    summary: z.string().trim().max(200).optional(),
    notes: z.string().trim().max(1000).optional(),
    preferredTime: z.string().datetime().optional().nullable(),
    occasionTag: z.string().trim().max(60).optional(),
    items: z
      .array(
        z.object({
          catalogItemId: objectIdString.optional().nullable(),
          name: z.string().trim().min(1).max(140).optional(),
          quantity: z.coerce.number().int().min(1).max(50).default(1),
          unitPriceMinor: z.coerce.number().int().min(0).optional(),
        })
      )
      .optional(),
    transportDetails: z
      .object({
        pickupTime: z.string().datetime().optional().nullable(),
        flightNumber: z.string().trim().max(20).optional(),
        vehicleType: z.string().trim().max(80).optional(),
        pickupLocation: z.string().trim().max(160).optional(),
        dropoffLocation: z.string().trim().max(160).optional(),
        driverName: z.string().trim().max(100).optional(),
        driverPhone: z.string().trim().max(40).optional(),
      })
      .optional()
      .nullable(),
  }),
};

export const transitionRequestSchema = {
  params: z.object({ requestId: objectIdString }),
  body: z.object({
    toStatus: z.enum(SERVICE_REQUEST_STATUSES),
    reason: z.string().trim().max(500).optional().default(''),
  }),
};

export const transportDispatchSchema = {
  params: z.object({ requestId: objectIdString }),
  body: z.object({
    driverName: z.string().trim().max(100).optional(),
    driverPhone: z.string().trim().max(40).optional(),
    vehicleType: z.string().trim().max(80).optional(),
    flightNumber: z.string().trim().max(20).optional(),
    pickupTime: z.string().datetime().optional(),
    pickupLocation: z.string().trim().max(160).optional(),
    dropoffLocation: z.string().trim().max(160).optional(),
    transportStatus: z.enum(TRANSPORT_STATUSES).optional(),
  }),
};

export const rateServiceSchema = {
  params: z.object({ requestId: objectIdString }),
  body: z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional().default(''),
  }),
};

export const createWakeUpSchema = {
  body: z.object({
    bookingId: objectIdString.optional().nullable(),
    roomId: objectIdString.optional().nullable(),
    scheduledAt: z.string().datetime(),
    recurrence: z.enum(['Once', 'Daily', 'Weekdays']).default('Once'),
    recurrenceUntil: z.string().datetime().optional().nullable(),
    notes: z.string().trim().max(400).optional(),
  }),
};

export const updateWakeUpStatusSchema = {
  params: z.object({ wakeUpId: objectIdString }),
  body: z.object({
    status: z.enum(['Scheduled', 'Due', 'Completed', 'Missed', 'Cancelled']),
    notes: z.string().trim().max(400).optional(),
  }),
};

export const nowScanBodySchema = {
  body: z
    .object({
      branchId: objectIdString.optional(),
      nowIso: z.string().datetime().optional(),
    })
    .optional(),
};
