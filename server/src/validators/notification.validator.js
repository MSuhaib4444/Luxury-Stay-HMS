import { z } from 'zod';
import { NOTIFICATION_CATEGORIES } from '../models/Engagement.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const idParamSchema = {
  params: z.object({ id: objectId }),
};

export const listNotificationsQuerySchema = {
  query: z.object({
    category: z.enum(NOTIFICATION_CATEGORIES).optional(),
    priority: z.enum(['Normal', 'High', 'Critical']).optional(),
    channel: z.enum(['InApp', 'Email', 'SMS', 'WhatsApp']).optional(),
    isRead: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const markAllReadSchema = {
  body: z
    .object({
      category: z.enum(NOTIFICATION_CATEGORIES).optional(),
    })
    .optional(),
};

const catPrefSchema = z.object({
  inApp: z.boolean().optional(),
  email: z.boolean().optional(),
  sms: z.boolean().optional(),
});

export const updatePreferencesSchema = {
  body: z.object({
    categories: z.record(z.enum(NOTIFICATION_CATEGORIES), catPrefSchema).optional(),
    quietHours: z
      .object({
        enabled: z.boolean().optional(),
        start: z
          .string()
          .regex(/^\d{2}:\d{2}$/)
          .optional(),
        end: z
          .string()
          .regex(/^\d{2}:\d{2}$/)
          .optional(),
      })
      .optional(),
  }),
};

export const templateKeyParamSchema = {
  params: z.object({ key: z.string().trim().min(2).max(80) }),
};

export const upsertEmailTemplateSchema = {
  params: z.object({ key: z.string().trim().min(2).max(80) }),
  body: z.object({
    scope: z.enum(['global', 'branch']).optional().default('global'),
    branchId: objectId.nullable().optional(),
    name: z.string().trim().max(120).optional(),
    category: z.string().trim().max(60).optional(),
    description: z.string().trim().max(400).optional(),
    subject: z.string().trim().min(2).max(200),
    htmlBody: z.string().min(4).max(20000),
    textBody: z.string().max(10000).optional(),
    variables: z.array(z.string().trim().max(60)).optional(),
    sampleData: z.record(z.string(), z.unknown()).optional(),
    isActive: z.boolean().optional().default(true),
  }),
};

export const previewEmailTemplateSchema = {
  params: z.object({ key: z.string().trim().min(2).max(80) }),
  body: z.object({
    branchId: objectId.nullable().optional(),
    subject: z.string().optional(),
    htmlBody: z.string().optional(),
    sampleData: z.record(z.string(), z.unknown()).optional(),
  }),
};

export const testSendEmailTemplateSchema = {
  params: z.object({ key: z.string().trim().min(2).max(80) }),
  body: z.object({
    toEmail: z.string().trim().email().optional(),
    branchId: objectId.nullable().optional(),
    subject: z.string().optional(),
    htmlBody: z.string().optional(),
    sampleData: z.record(z.string(), z.unknown()).optional(),
  }),
};

export const createAnnouncementSchema = {
  body: z.object({
    branchId: objectId.nullable().optional(),
    title: z.string().trim().min(2).max(160),
    message: z.string().trim().min(2).max(2000),
    audience: z.enum(['AllStaff', 'BranchStaff', 'Guests', 'All']).optional().default('AllStaff'),
    targetRoles: z.array(z.string().trim().max(60)).optional().default([]),
    severity: z.enum(['Info', 'Warning', 'Critical']).optional().default('Info'),
    showBanner: z.boolean().optional().default(true),
    isPinned: z.boolean().optional().default(false),
    isActive: z.boolean().optional().default(true),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().nullable().optional(),
  }),
};

export const updateAnnouncementSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    title: z.string().trim().min(2).max(160).optional(),
    message: z.string().trim().min(2).max(2000).optional(),
    audience: z.enum(['AllStaff', 'BranchStaff', 'Guests', 'All']).optional(),
    targetRoles: z.array(z.string().trim().max(60)).optional(),
    severity: z.enum(['Info', 'Warning', 'Critical']).optional(),
    showBanner: z.boolean().optional(),
    isPinned: z.boolean().optional(),
    isActive: z.boolean().optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().nullable().optional(),
  }),
};
