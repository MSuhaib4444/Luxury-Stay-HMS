import { z } from 'zod';
import {
  HOUSEKEEPING_PRIORITY_TAGS,
  PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
} from '../models/constants.js';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const booleanFromInput = z.union([
  z.boolean(),
  z.enum(['true', 'false', '1', '0', '']).transform((v) => v === 'true' || v === '1'),
]);

export const boardQuerySchema = {
  query: z.object({
    branchId: objectIdString.optional(),
    status: z.string().trim().optional(),
    taskType: z.enum(TASK_TYPES).optional(),
    floor: z.union([z.coerce.number().int(), z.literal('')]).optional(),
    assignedTo: z.string().trim().optional(),
    shiftDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    search: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
};

export const taskIdParamSchema = {
  params: z.object({
    taskId: objectIdString,
  }),
};

export const roomIdParamSchema = {
  params: z.object({
    roomId: objectIdString,
  }),
};

export const supplyIdParamSchema = {
  params: z.object({
    supplyId: objectIdString,
  }),
};

export const lostFoundIdParamSchema = {
  params: z.object({
    itemId: objectIdString,
  }),
};

export const createTaskSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    roomId: objectIdString,
    bookingId: objectIdString.optional().nullable(),
    taskType: z.enum(TASK_TYPES).default('CheckoutClean'),
    priority: z.enum(PRIORITIES).default('Medium'),
    priorityTag: z.enum(HOUSEKEEPING_PRIORITY_TAGS).optional().nullable(),
    scheduledFor: z.string().datetime().optional(),
    assignedTo: objectIdString.optional().nullable(),
    notes: z.string().trim().max(1000).optional(),
    checklist: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(200),
          required: z.boolean().optional(),
        })
      )
      .optional(),
  }),
};

export const assignTasksSchema = {
  body: z.object({
    taskIds: z.array(objectIdString).min(1),
    assignedTo: objectIdString.optional().nullable(),
  }),
};

export const autoBalanceSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    taskIds: z.array(objectIdString).optional().nullable(),
  }),
};

export const attendanceSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    staffId: objectIdString,
    status: z.enum(['Present', 'Absent']),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
    reason: z.string().trim().max(400).optional(),
  }),
};

export const startTaskSchema = {
  ...taskIdParamSchema,
  body: z
    .object({
      overrideDnd: z.boolean().optional(),
    })
    .optional(),
};

export const progressTaskSchema = {
  ...taskIdParamSchema,
  body: z.object({
    checklist: z
      .array(
        z.object({
          index: z.number().int().min(0).optional(),
          label: z.string().trim().min(1).optional(),
          checked: z.boolean(),
        })
      )
      .optional(),
    notes: z.string().trim().max(2000).optional(),
  }),
};

export const finishTaskSchema = {
  ...taskIdParamSchema,
  body: z
    .object({
      notes: z.string().trim().max(2000).optional(),
      consumables: z
        .array(
          z.object({
            supplyItemId: objectIdString,
            quantity: z.number().min(0),
          })
        )
        .optional()
        .nullable(),
    })
    .optional(),
};

export const skipDndSchema = {
  ...taskIdParamSchema,
  body: z
    .object({
      reason: z.string().trim().max(400).optional(),
    })
    .optional(),
};

export const inspectTaskSchema = {
  ...taskIdParamSchema,
  body: z.object({
    decision: z.enum(['Pass', 'Reject']),
    comment: z.string().trim().max(1000).optional().default(''),
  }),
};

export const reportIssueSchema = {
  ...taskIdParamSchema,
  body: z.object({
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(3).max(2000),
    category: z
      .enum(['Plumbing', 'Electrical', 'HVAC', 'Carpentry', 'IT', 'Safety', 'General'])
      .default('General'),
    severity: z.enum(['Minor', 'Moderate', 'Major', 'Critical']).default('Moderate'),
    roomOutOfOrder: booleanFromInput.optional().default(false),
  }),
};

export const toggleDndSchema = {
  ...roomIdParamSchema,
  body: z.object({
    doNotDisturb: z.boolean(),
  }),
};

export const makeUpRoomSchema = {
  body: z.object({
    roomId: objectIdString.optional().nullable(),
    bookingId: objectIdString.optional().nullable(),
    notes: z.string().trim().max(500).optional(),
  }),
};

export const checklistTemplateSchema = {
  body: z.object({
    _id: objectIdString.optional(),
    branchId: objectIdString.optional(),
    roomType: objectIdString.optional().nullable(),
    name: z.string().trim().min(2).max(120),
    taskType: z.enum(TASK_TYPES),
    items: z
      .array(
        z.object({
          label: z.string().trim().min(2).max(200),
          required: z.boolean().optional(),
        })
      )
      .min(1),
    isActive: z.boolean().optional(),
  }),
};

export const deepCleanScheduleSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    roomType: objectIdString.optional().nullable(),
    room: objectIdString.optional().nullable(),
    name: z.string().trim().min(2).max(120),
    frequencyDays: z.coerce.number().int().min(1).max(365),
    nextDueAt: z.string().optional(),
    isActive: z.boolean().optional(),
  }),
};

export const supplyUpsertSchema = {
  body: z.object({
    _id: objectIdString.optional(),
    branchId: objectIdString.optional(),
    name: z.string().trim().min(2).max(120),
    sku: z.string().trim().max(40).optional(),
    category: z.enum(['Linen', 'Amenities', 'Cleaning']).default('Cleaning'),
    unit: z.string().trim().max(30).default('pcs'),
    stockQty: z.coerce.number().min(0),
    reorderLevel: z.coerce.number().min(0),
    defaultUsagePerTask: z
      .object({
        CheckoutClean: z.coerce.number().min(0).optional(),
        Stayover: z.coerce.number().min(0).optional(),
        DeepClean: z.coerce.number().min(0).optional(),
        Turndown: z.coerce.number().min(0).optional(),
        SpecialRequest: z.coerce.number().min(0).optional(),
      })
      .optional(),
  }),
};

export const supplyAdjustSchema = {
  ...supplyIdParamSchema,
  body: z.object({
    delta: z.coerce.number().refine((v) => v !== 0, 'Adjustment delta must be non-zero'),
    reason: z.string().trim().max(300).optional(),
  }),
};

export const lostFoundCreateSchema = {
  body: z.object({
    branchId: objectIdString.optional(),
    roomId: objectIdString.optional().nullable(),
    taskId: objectIdString.optional().nullable(),
    location: z.string().trim().max(160).optional(),
    itemName: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).optional(),
    category: z.string().trim().max(60).optional(),
  }),
};

export const lostFoundUpdateStatusSchema = {
  ...lostFoundIdParamSchema,
  body: z.object({
    status: z.enum(['Claimed', 'Disposed']),
    claimedByName: z.string().trim().max(120).optional(),
    contact: z.string().trim().max(120).optional(),
    idReference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(500).optional(),
  }),
};

export const metricsQuerySchema = {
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

export { TASK_STATUSES };
