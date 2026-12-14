import * as emailTemplateService from '../services/emailTemplate.service.js';
import * as notificationService from '../services/notification.service.js';
import { processDailyOperationalReminders } from '../jobs/notificationJobs.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications(req, req.query);
  return sendSuccess(res, { data });
});

export const getUnreadCount = asyncHandler(async (req, res) => {
  const data = await notificationService.getUnreadCount(req);
  return sendSuccess(res, { data });
});

export const markRead = asyncHandler(async (req, res) => {
  const data = await notificationService.markNotificationRead(req, req.params.id);
  return sendSuccess(res, { data, message: 'Notification marked as read' });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const data = await notificationService.markAllNotificationsRead(req, req.body || {});
  return sendSuccess(res, { data, message: 'Notifications marked as read' });
});

export const deleteNotification = asyncHandler(async (req, res) => {
  const data = await notificationService.deleteNotification(req, req.params.id);
  return sendSuccess(res, { data, message: 'Notification deleted' });
});

export const getPreferences = asyncHandler(async (req, res) => {
  const data = await notificationService.getUserNotificationPreferences(req.user.id);
  return sendSuccess(res, { data });
});

export const updatePreferences = asyncHandler(async (req, res) => {
  const data = await notificationService.updateUserNotificationPreferences(req, req.body);
  return sendSuccess(res, { data, message: 'Notification preferences updated' });
});

export const listTemplates = asyncHandler(async (req, res) => {
  const data = await emailTemplateService.listEmailTemplates(req, req.query);
  return sendSuccess(res, { data });
});

export const upsertTemplate = asyncHandler(async (req, res) => {
  const data = await emailTemplateService.upsertEmailTemplate(req, req.params.key, req.body);
  return sendSuccess(res, { data, message: 'Email template saved' });
});

export const resetTemplate = asyncHandler(async (req, res) => {
  const data = await emailTemplateService.resetEmailTemplateOverride(
    req,
    req.params.key,
    req.query.branchId || null
  );
  return sendSuccess(res, { data, message: 'Template override reset to default' });
});

export const previewTemplate = asyncHandler(async (req, res) => {
  const data = await emailTemplateService.previewEmailTemplate(req, req.params.key, req.body);
  return sendSuccess(res, { data });
});

export const testSendTemplate = asyncHandler(async (req, res) => {
  const data = await emailTemplateService.sendTestEmailTemplate(req, req.params.key, req.body);
  return sendSuccess(res, { data, message: `Test email dispatched to ${data.sentTo}` });
});

export const listActiveAnnouncements = asyncHandler(async (req, res) => {
  const data = await notificationService.listActiveAnnouncementsForUser(req, req.query);
  return sendSuccess(res, { data });
});

export const listAllAnnouncements = asyncHandler(async (req, res) => {
  const data = await notificationService.listAllAnnouncements(req, req.query);
  return sendSuccess(res, { data });
});

export const createAnnouncement = asyncHandler(async (req, res) => {
  const data = await notificationService.createAnnouncement(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Announcement published' });
});

export const updateAnnouncement = asyncHandler(async (req, res) => {
  const data = await notificationService.updateAnnouncement(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Announcement updated' });
});

export const deleteAnnouncement = asyncHandler(async (req, res) => {
  const data = await notificationService.deleteAnnouncement(req, req.params.id);
  return sendSuccess(res, { data, message: 'Announcement deleted' });
});

export const triggerOperationalReminders = asyncHandler(async (req, res) => {
  const data = await processDailyOperationalReminders({
    branchId: req.body?.branchId || req.branchId || null,
  });
  return sendSuccess(res, { data, message: 'Daily arrival and check-out reminders processed' });
});
