import { Router } from 'express';
import * as feedbackController from '../controllers/feedback.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, authorizeAny, requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  feedbackIdParamSchema,
  issueFeedbackTokenSchema,
  listFeedbackQuerySchema,
  moderateFeedbackSchema,
  replyFeedbackSchema,
  submitInStayFeedbackSchema,
  updateComplaintSchema,
} from '../validators/feedback.validator.js';

const router = Router();

router.get(
  '/',
  authenticate,
  requireStaff,
  authorize('feedback.read'),
  validate(listFeedbackQuerySchema),
  feedbackController.listFeedback
);

router.get(
  '/analytics',
  authenticate,
  requireStaff,
  authorize('feedback.read'),
  validate(listFeedbackQuerySchema),
  feedbackController.getFeedbackAnalytics
);

router.post(
  '/in-stay',
  authenticate,
  authorizeAny('guest.self', 'checkin.execute', 'feedback.respond'),
  validate(submitInStayFeedbackSchema),
  feedbackController.submitInStayFeedback
);

router.post(
  '/tokens/issue',
  authenticate,
  requireStaff,
  authorize('feedback.respond'),
  validate(issueFeedbackTokenSchema),
  feedbackController.issueFeedbackToken
);

router.get(
  '/:id',
  authenticate,
  requireStaff,
  authorize('feedback.read'),
  validate(feedbackIdParamSchema),
  feedbackController.getFeedbackDetail
);

router.patch(
  '/:id/moderate',
  authenticate,
  requireStaff,
  authorize('feedback.respond'),
  validate(moderateFeedbackSchema),
  feedbackController.moderateFeedback
);

router.post(
  '/:id/reply',
  authenticate,
  requireStaff,
  authorize('feedback.respond'),
  validate(replyFeedbackSchema),
  feedbackController.replyToFeedback
);

router.patch(
  '/:id/complaint',
  authenticate,
  requireStaff,
  authorize('feedback.respond'),
  validate(updateComplaintSchema),
  feedbackController.updateComplaintTask
);

registerRouteDocs('/feedback', {
  get: {
    tags: ['Feedback'],
    summary: 'List guest feedback & complaint tasks with branch scoping and filters',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated feedback list' } },
  },
});
registerRouteDocs('/feedback/analytics', {
  get: {
    tags: ['Feedback'],
    summary: 'Get feedback rating trend, category averages, NPS, lexicon themes & response metrics',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Feedback analytics payload' } },
  },
});
registerRouteDocs('/feedback/in-stay', {
  post: {
    tags: ['Feedback'],
    summary: 'Submit in-stay guest feedback (requires authenticated guest)',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'In-stay feedback recorded' } },
  },
});
registerRouteDocs('/feedback/tokens/issue', {
  post: {
    tags: ['Feedback'],
    summary: 'Issue a post-stay feedback token for a booking',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Feedback token issued' } },
  },
});
registerRouteDocs('/feedback/{id}', {
  get: {
    tags: ['Feedback'],
    summary: 'Get feedback item details by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Feedback item details' } },
  },
});
registerRouteDocs('/feedback/{id}/moderate', {
  patch: {
    tags: ['Feedback'],
    summary: 'Approve, reject, publish, or feature a guest review',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Updated review moderation status' } },
  },
});
registerRouteDocs('/feedback/{id}/reply', {
  post: {
    tags: ['Feedback'],
    summary: 'Send a public or private manager response emailed to the guest',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reply recorded and sent' } },
  },
});
registerRouteDocs('/feedback/{id}/complaint', {
  patch: {
    tags: ['Feedback'],
    summary: 'Update or resolve a low-rating complaint follow-up task',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Complaint task updated' } },
  },
});

export default router;
