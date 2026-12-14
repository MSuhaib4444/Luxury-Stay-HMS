import * as paymentService from '../services/payments/payment.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const createIntent = asyncHandler(async (req, res) => {
  const data = await paymentService.createPaymentIntent(req, req.body);
  return sendSuccess(res, {
    statusCode: data.idempotentReplay ? 200 : 201,
    data,
    message: 'Payment intent ready',
  });
});

export const getIntent = asyncHandler(async (req, res) => {
  const data = await paymentService.getPaymentIntentById(req, req.params.id);
  return sendSuccess(res, { data });
});

export const confirmIntent = asyncHandler(async (req, res) => {
  const data = await paymentService.confirmPaymentIntent(req, req.params.id, req.body);
  const msg = data.requiresAction
    ? '3-D Secure verification required'
    : data.intent.status === 'Failed'
      ? data.intent.failureMessage || 'Payment failed'
      : 'Payment confirmed';
  return sendSuccess(res, { data, message: msg });
});

export const cancelIntent = asyncHandler(async (req, res) => {
  const data = await paymentService.cancelPaymentIntent(req, req.params.id);
  return sendSuccess(res, { data, message: 'Payment intent cancelled' });
});

export const refundIntent = asyncHandler(async (req, res) => {
  const data = await paymentService.refundPaymentIntent(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Payment refunded' });
});
