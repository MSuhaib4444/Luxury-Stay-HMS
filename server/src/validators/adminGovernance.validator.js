import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const listAuditLogsSchema = {
  query: z.object({
    branchId: z.string().trim().max(40).optional(),
    actorId: objectId.optional(),
    entityType: z.string().trim().max(60).optional(),
    entityId: z.string().trim().max(80).optional(),
    action: z.string().trim().max(80).optional(),
    search: z.string().trim().max(120).optional(),
    from: z.string().trim().max(40).optional(),
    to: z.string().trim().max(40).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(25),
    sort: z.string().trim().max(40).optional(),
  }),
};

export const exportAuditLogsSchema = {
  query: z.object({
    format: z.enum(['csv', 'json']).optional().default('csv'),
    branchId: z.string().trim().max(40).optional(),
    entityType: z.string().trim().max(60).optional(),
    action: z.string().trim().max(80).optional(),
    search: z.string().trim().max(120).optional(),
    from: z.string().trim().max(40).optional(),
    to: z.string().trim().max(40).optional(),
  }),
};

export const listDataRequestsSchema = {
  query: z.object({
    status: z.enum(['Pending', 'InProgress', 'Completed', 'Rejected']).optional(),
    type: z.enum(['Export', 'Rectification', 'Erasure']).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const processDataRequestSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    action: z.enum(['InProgress', 'Complete', 'Reject']),
    notes: z.string().trim().max(1000).optional().default(''),
    rejectionReason: z.string().trim().max(500).optional().default(''),
    overrideFields: z
      .object({
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().min(1).max(80).optional(),
        phone: z.string().trim().max(40).optional(),
        nationality: z.string().trim().max(80).optional(),
      })
      .optional(),
  }),
};

export const listBackupsSchema = {
  query: z.object({
    status: z.enum(['Running', 'Completed', 'Failed']).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  }),
};

export const backupIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const restoreBackupSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    confirmPhrase: z.string().trim().min(1, 'Confirmation phrase is required'),
  }),
};

export const listSystemLogsSchema = {
  query: z.object({
    level: z.enum(['all', 'error', 'warn', 'info']).optional().default('all'),
    search: z.string().trim().max(120).optional().default(''),
    limit: z.coerce.number().int().min(10).max(200).optional().default(100),
  }),
};

export const updateMaintenanceSchema = {
  body: z.object({
    maintenanceMode: z.boolean(),
    message: z.string().trim().max(400).optional().default(''),
    startAt: z.string().trim().max(60).optional().default(''),
    endAt: z.string().trim().max(60).optional().default(''),
  }),
};
