import { Router } from 'express';
import * as notificationController from '../controllers/notification.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, authorizeAny, requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createAnnouncementSchema,
  idParamSchema,
  listNotificationsQuerySchema,
  markAllReadSchema,
  previewEmailTemplateSchema,
  templateKeyParamSchema,
  testSendEmailTemplateSchema,
  updateAnnouncementSchema,
  updatePreferencesSchema,
  upsertEmailTemplateSchema,
} from '../validators/notification.validator.js';

const router = Router();

router.get(
  '/',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  validate(listNotificationsQuerySchema),
  notificationController.listNotifications
);
router.get(
  '/unread-count',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  notificationController.getUnreadCount
);
router.post(
  '/mark-all-read',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  validate(markAllReadSchema),
  notificationController.markAllRead
);
router.patch(
  '/:id/read',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  validate(idParamSchema),
  notificationController.markRead
);
router.delete(
  '/:id',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  validate(idParamSchema),
  notificationController.deleteNotification
);

router.get(
  '/preferences',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  notificationController.getPreferences
);
router.put(
  '/preferences',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  validate(updatePreferencesSchema),
  notificationController.updatePreferences
);

router.get(
  '/announcements/active',
  authenticate,
  authorizeAny('notifications.read', 'guest.self'),
  notificationController.listActiveAnnouncements
);

router.get(
  '/announcements',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  notificationController.listAllAnnouncements
);
router.post(
  '/announcements',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(createAnnouncementSchema),
  notificationController.createAnnouncement
);
router.patch(
  '/announcements/:id',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(updateAnnouncementSchema),
  notificationController.updateAnnouncement
);
router.delete(
  '/announcements/:id',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(idParamSchema),
  notificationController.deleteAnnouncement
);

router.get(
  '/templates',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  notificationController.listTemplates
);
router.put(
  '/templates/:key',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(upsertEmailTemplateSchema),
  notificationController.upsertTemplate
);
router.delete(
  '/templates/:key',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(templateKeyParamSchema),
  notificationController.resetTemplate
);
router.post(
  '/templates/:key/preview',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(previewEmailTemplateSchema),
  notificationController.previewTemplate
);
router.post(
  '/templates/:key/test-send',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  validate(testSendEmailTemplateSchema),
  notificationController.testSendTemplate
);

router.post(
  '/jobs/daily-reminders',
  authenticate,
  requireStaff,
  authorize('notifications.manage'),
  notificationController.triggerOperationalReminders
);

registerRouteDocs('/notifications', {
  get: {
    tags: ['Notifications'],
    summary: 'List authenticated user notifications with unread count and category filters',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated notifications and unread count' } },
  },
});
registerRouteDocs('/notifications/unread-count', {
  get: {
    tags: ['Notifications'],
    summary: 'Get unread notification count for authenticated user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Unread count' } },
  },
});
registerRouteDocs('/notifications/mark-all-read', {
  post: {
    tags: ['Notifications'],
    summary: 'Mark all notifications as read',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'All notifications marked read' } },
  },
});
registerRouteDocs('/notifications/{id}/read', {
  patch: {
    tags: ['Notifications'],
    summary: 'Mark a single notification as read',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Notification marked read' } },
  },
});
registerRouteDocs('/notifications/{id}', {
  delete: {
    tags: ['Notifications'],
    summary: 'Delete a notification',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Notification deleted' } },
  },
});
registerRouteDocs('/notifications/preferences', {
  get: {
    tags: ['Notifications'],
    summary: 'Get user category & channel notification preferences',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'User notification preferences' } },
  },
  put: {
    tags: ['Notifications'],
    summary: 'Update notification preferences per category and channel',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Preferences saved' } },
  },
});
registerRouteDocs('/notifications/templates', {
  get: {
    tags: ['Notifications'],
    summary: 'List editable email templates merged with built-in system defaults',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Email template catalogue' } },
  },
});
registerRouteDocs('/notifications/templates/{key}', {
  put: {
    tags: ['Notifications'],
    summary: 'Update an email template',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Template updated' } },
  },
  delete: {
    tags: ['Notifications'],
    summary: 'Reset a customized email template to system default',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Template reset' } },
  },
});
registerRouteDocs('/notifications/templates/{key}/preview', {
  post: {
    tags: ['Notifications'],
    summary: 'Render an email template preview with sample variables',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Rendered template preview' } },
  },
});
registerRouteDocs('/notifications/templates/{key}/test-send', {
  post: {
    tags: ['Notifications'],
    summary: 'Send a test email using a template',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Test email sent' } },
  },
});
registerRouteDocs('/notifications/announcements', {
  get: {
    tags: ['Notifications'],
    summary: 'List announcements (staff management)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Announcements list' } },
  },
  post: {
    tags: ['Notifications'],
    summary: 'Create an operational or guest announcement with optional expiry and role filter',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Announcement created and dispatched' } },
  },
});
registerRouteDocs('/notifications/announcements/active', {
  get: {
    tags: ['Notifications'],
    summary: 'Get active announcements for current user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Active announcements' } },
  },
});
registerRouteDocs('/notifications/announcements/{id}', {
  patch: {
    tags: ['Notifications'],
    summary: 'Update an announcement',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Announcement updated' } },
  },
  delete: {
    tags: ['Notifications'],
    summary: 'Delete an announcement',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Announcement deleted' } },
  },
});
registerRouteDocs('/notifications/jobs/daily-reminders', {
  post: {
    tags: ['Notifications'],
    summary: 'Trigger daily arrival/check-out operational reminder notifications',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Daily reminders processed' } },
  },
});

export default router;
