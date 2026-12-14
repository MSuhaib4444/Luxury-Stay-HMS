import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const rating1to5 = z.coerce.number().int().min(1).max(5);

const categoryRatingsSchema = z
  .object({
    cleanliness: rating1to5.optional(),
    staff: rating1to5.optional(),
    comfort: rating1to5.optional(),
    food: rating1to5.optional(),
    value: rating1to5.optional(),
    location: rating1to5.optional(),
    service: rating1to5.optional(),
    dining: rating1to5.optional(),
  })
  .optional();

export const publicTokenParamSchema = {
  params: z.object({
    token: z.string().trim().min(16).max(128),
  }),
};

export const submitPublicTokenFeedbackSchema = {
  params: z.object({
    token: z.string().trim().min(16).max(128),
  }),
  body: z.object({
    overallRating: rating1to5,
    categoryRatings: categoryRatingsSchema,
    recommendScore: z.coerce.number().int().min(0).max(10).optional().nullable(),
    comment: z.string().trim().max(2000).optional().default(''),
    consentToPublish: z.boolean().optional().default(false),
    department: z.string().trim().max(60).optional(),
  }),
};

export const submitInStayFeedbackSchema = {
  body: z.object({
    bookingId: objectIdSchema.optional(),
    roomId: objectIdSchema.optional(),
    overallRating: rating1to5,
    categoryRatings: categoryRatingsSchema,
    recommendScore: z.coerce.number().int().min(0).max(10).optional().nullable(),
    comment: z.string().trim().max(2000).optional().default(''),
    consentToPublish: z.boolean().optional().default(false),
    department: z.string().trim().max(60).optional(),
    staffInvolved: z.array(objectIdSchema).optional(),
  }),
};

export const issueFeedbackTokenSchema = {
  body: z.object({
    bookingId: objectIdSchema,
    expiresInDays: z.coerce.number().int().min(1).max(60).optional().default(14),
    sendEmail: z.boolean().optional().default(true),
  }),
};

export const feedbackIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

export const listFeedbackQuerySchema = {
  query: z.object({
    branchId: objectIdSchema.optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    minRating: z.coerce.number().int().min(1).max(5).optional(),
    maxRating: z.coerce.number().int().min(1).max(5).optional(),
    dateFrom: z.string().trim().optional(),
    dateTo: z.string().trim().optional(),
    category: z.enum(['cleanliness', 'staff', 'comfort', 'food', 'value', 'location']).optional(),
    department: z.string().trim().max(60).optional(),
    status: z.enum(['New', 'Reviewed', 'ActionRequired', 'Resolved']).optional(),
    moderationStatus: z.enum(['Pending', 'Approved', 'Rejected']).optional(),
    sourceType: z.enum(['PostStay', 'InStay', 'ServiceRating']).optional(),
    isPublished: z.enum(['true', 'false']).optional(),
    isFeatured: z.enum(['true', 'false']).optional(),
    onlyComplaints: z.enum(['true', 'false']).optional(),
    complaintStatus: z.enum(['Open', 'InProgress', 'Resolved']).optional(),
    search: z.string().trim().max(120).optional(),
    granularity: z.enum(['day', 'month']).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const moderateFeedbackSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    moderationStatus: z.enum(['Pending', 'Approved', 'Rejected']).optional(),
    isPublished: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    rejectionReason: z.string().trim().max(400).optional(),
  }),
};

export const replyFeedbackSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    body: z.string().trim().min(2).max(2000),
    visibility: z.enum(['Public', 'Private']).optional().default('Public'),
  }),
};

export const updateComplaintSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    status: z.enum(['Open', 'InProgress', 'Resolved']).optional(),
    priority: z.enum(['Normal', 'High', 'Urgent']).optional(),
    assignedTo: objectIdSchema.nullable().optional(),
    dueAt: z.string().datetime().optional(),
    actionPlan: z.string().trim().max(1000).optional(),
    resolutionNotes: z.string().trim().max(1000).optional(),
  }),
};
