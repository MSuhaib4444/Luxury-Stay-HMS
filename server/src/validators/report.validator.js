import { z } from 'zod';

const objectIdOrAll = z
  .string()
  .refine((v) => v === 'all' || /^[0-9a-fA-F]{24}$/.test(v), 'Invalid branch identifier');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const BASE_REPORTS = [
  'occupancy_adr_revpar',
  'revenue_breakdown',
  'bookings_pace',
  'cancellations_noshow',
  'guest_demographics',
  'operations_performance',
  'feedback_summary',
  'tax_summary',
  'night_audit_summary',
];

const DATE_PRESETS = ['last_7d', 'last_14d', 'last_30d', 'last_90d', 'mtd', 'custom'];

export const savedReportIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const analyticsQuerySchema = {
  query: z.object({
    branchId: objectIdOrAll.optional(),
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
    datePreset: z.enum(DATE_PRESETS).optional(),
    view: z.enum(['manager', 'super_admin', 'accountant']).optional(),
    refresh: z.enum(['true', 'false']).optional(),
  }),
};

export const forecastQuerySchema = {
  query: z.object({
    branchId: objectIdOrAll.optional(),
    horizonDays: z.coerce
      .number()
      .int()
      .refine((v) => [30, 60, 90].includes(v))
      .optional()
      .default(30),
    historyDays: z.coerce.number().int().min(14).max(365).optional().default(180),
    backtestDays: z.coerce.number().int().min(5).max(30).optional().default(14),
    highThreshold: z.coerce.number().min(50).max(100).optional().default(80),
    lowThreshold: z.coerce.number().min(0).max(70).optional().default(40),
  }),
};

export const generateForecastSuggestionsSchema = {
  body: z.object({
    branchId: objectIdOrAll.optional(),
    highThreshold: z.coerce.number().min(50).max(100).optional().default(80),
    lowThreshold: z.coerce.number().min(0).max(70).optional().default(40),
  }),
};

export const runReportSchema = {
  body: z.object({
    baseReport: z.enum(BASE_REPORTS),
    branchId: objectIdOrAll.optional(),
    columns: z.array(z.string().trim()).max(20).optional(),
    filters: z.record(z.any()).optional(),
    groupBy: z.string().trim().max(40).optional(),
    datePreset: z.enum(DATE_PRESETS).optional(),
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(200).optional().default(25),
    format: z.enum(['csv', 'xlsx', 'pdf']).optional(),
  }),
};

export const exportReportQuerySchema = {
  query: z.object({
    baseReport: z.enum(BASE_REPORTS),
    format: z.enum(['csv', 'xlsx', 'pdf']).optional().default('csv'),
    branchId: objectIdOrAll.optional(),
    datePreset: z.enum(DATE_PRESETS).optional(),
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
    groupBy: z.string().trim().max(40).optional(),
    columns: z.string().optional(),
    savedReportId: objectId.optional(),
  }),
};

const scheduleSchema = z.object({
  enabled: z.boolean().optional(),
  frequency: z.enum(['None', 'Daily', 'Weekly']).optional(),
  format: z.enum(['csv', 'xlsx', 'pdf']).optional(),
  recipients: z.array(z.string().trim().email()).max(10).optional(),
});

export const createSavedReportSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(400).optional(),
    branchId: objectIdOrAll.optional().nullable(),
    baseReport: z.enum(BASE_REPORTS),
    columns: z.array(z.string().trim()).max(20).optional(),
    filters: z.record(z.any()).optional(),
    groupBy: z.string().trim().max(40).optional(),
    datePreset: z.enum(DATE_PRESETS).optional().default('last_30d'),
    customStartDate: z.string().trim().optional().nullable(),
    customEndDate: z.string().trim().optional().nullable(),
    isShared: z.boolean().optional().default(true),
    schedule: scheduleSchema.optional(),
  }),
};

export const updateSavedReportSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(400).optional(),
    columns: z.array(z.string().trim()).max(20).optional(),
    filters: z.record(z.any()).optional(),
    groupBy: z.string().trim().max(40).optional(),
    datePreset: z.enum(DATE_PRESETS).optional(),
    customStartDate: z.string().trim().optional().nullable(),
    customEndDate: z.string().trim().optional().nullable(),
    schedule: scheduleSchema.optional(),
  }),
};
