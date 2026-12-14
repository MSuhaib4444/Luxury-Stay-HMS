import * as feedbackService from '../services/feedback.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendPaginated, sendSuccess } from '../utils/response.js';

export const listFeedback = asyncHandler(async (req, res) => {
  const result = await feedbackService.listFeedback(req, req.query);
  return sendPaginated(res, result);
});

export const getFeedbackAnalytics = asyncHandler(async (req, res) => {
  const data = await feedbackService.getFeedbackAnalytics(req, req.query);
  return sendSuccess(res, { data });
});

export const getFeedbackDetail = asyncHandler(async (req, res) => {
  const data = await feedbackService.getFeedbackDetail(req, req.params.id);
  return sendSuccess(res, { data });
});

export const submitInStayFeedback = asyncHandler(async (req, res) => {
  const data = await feedbackService.submitInStayFeedback(req, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'In-stay feedback recorded', data });
});

export const issueFeedbackToken = asyncHandler(async (req, res) => {
  const result = await feedbackService.issueFeedbackTokenForBooking(req.body.bookingId, {
    expiresInDays: req.body.expiresInDays,
    sendEmail: req.body.sendEmail,
    req,
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Post-stay feedback invitation issued',
    data: result,
  });
});

export const moderateFeedback = asyncHandler(async (req, res) => {
  const data = await feedbackService.moderateFeedback(req, req.params.id, req.body);
  return sendSuccess(res, { message: 'Feedback moderation updated', data });
});

export const replyToFeedback = asyncHandler(async (req, res) => {
  const data = await feedbackService.replyToFeedback(req, req.params.id, req.body);
  return sendSuccess(res, { message: 'Manager response recorded and emailed to guest', data });
});

export const updateComplaintTask = asyncHandler(async (req, res) => {
  const data = await feedbackService.updateComplaintTask(req, req.params.id, req.body);
  return sendSuccess(res, { message: 'Complaint follow-up task updated', data });
});
