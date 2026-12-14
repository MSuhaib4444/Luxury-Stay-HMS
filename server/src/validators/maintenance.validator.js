import { z } from 'zod';
import { MAINTENANCE_CATEGORIES, PRIORITIES, TICKET_STATUSES } from '../models/constants.js';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const ticketIdParamSchema = {
  params: z.object({
    ticketId: objectIdString,
  }),
};

export const listTicketsQuerySchema = {
  query: z.object({
    branchId: objectIdString.optional(),
    status: z.string().trim().optional(),
    category: z.enum(MAINTENANCE_CATEGORIES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    roomId: objectIdString.optional(),
    assignedTo: z.string().trim().optional(),
    mine: z.enum(['true', 'false']).optional(),
    breached: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
};

export const suggestTechQuerySchema = {
  query: z.object({
    branchId: objectIdString.optional(),
    category: z.enum(MAINTENANCE_CATEGORIES).optional(),
  }),
};

export const createTicketSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    roomId: objectIdString.optional().nullable(),
    bookingId: objectIdString.optional().nullable(),
    location: z.string().trim().max(160).optional(),
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
    description: z.string().trim().min(3, 'Description is required').max(2000),
    category: z.enum(MAINTENANCE_CATEGORIES).default('General'),
    severity: z.enum(['Minor', 'Moderate', 'Major', 'Critical']).default('Moderate'),
    priority: z.enum(PRIORITIES).default('Medium'),
    assignedTo: objectIdString.optional().nullable(),
    roomImpact: z.enum(['None', 'Maintenance', 'Out of Order']).default('None'),
    expectedReturnDate: z.string().optional().nullable(),
  }),
};

export const assignTicketSchema = {
  ...ticketIdParamSchema,
  body: z.object({
    assignedTo: objectIdString.optional().nullable(),
    autoAssign: z.boolean().optional(),
  }),
};

export const transitionTicketSchema = {
  ...ticketIdParamSchema,
  body: z.object({
    toStatus: z.enum(TICKET_STATUSES),
    reason: z.string().trim().max(1000).optional().default(''),
  }),
};

export const roomImpactSchema = {
  ...ticketIdParamSchema,
  body: z.object({
    roomImpact: z.enum(['None', 'Maintenance', 'Out of Order']),
    expectedReturnDate: z.string().optional().nullable(),
  }),
};

export const commentSchema = {
  ...ticketIdParamSchema,
  body: z.object({
    body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  }),
};

export const workLogSchema = {
  ...ticketIdParamSchema,
  body: z.object({
    summary: z.string().trim().min(2, 'Work summary is required').max(1000),
    minutesSpent: z.coerce.number().int().min(1).max(1440),
    partsUsed: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          quantity: z.coerce.number().int().min(1).default(1),
        })
      )
      .optional()
      .default([]),
    costMinor: z.coerce.number().int().min(0).optional().default(0),
  }),
};

export const slaScanSchema = {
  body: z
    .object({
      branchId: objectIdString.optional(),
      nowIso: z.string().datetime().optional(),
    })
    .optional(),
};

export const preventiveScheduleCreateSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    roomId: objectIdString.optional().nullable(),
    roomTypeId: objectIdString.optional().nullable(),
    location: z.string().trim().max(160).optional(),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(MAINTENANCE_CATEGORIES).default('General'),
    priority: z.enum(PRIORITIES).default('Medium'),
    assignedTo: objectIdString.optional().nullable(),
    frequencyDays: z.coerce.number().int().min(1).max(365),
    nextDueAt: z.string().optional(),
    isActive: z.boolean().optional(),
  }),
};

export const preventiveRunDueSchema = {
  body: z
    .object({
      branchId: objectIdString.optional(),
      nowIso: z.string().datetime().optional(),
    })
    .optional(),
};

export const reportsQuerySchema = {
  query: z.object({
    branchId: objectIdString.optional(),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
};
