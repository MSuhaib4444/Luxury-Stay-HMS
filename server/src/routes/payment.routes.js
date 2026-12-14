import { Router } from 'express';
import * as paymentController from '../controllers/payment.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, authorizeAny, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  confirmPaymentIntentSchema,
  createPaymentIntentSchema,
  intentIdParamSchema,
  refundPaymentIntentSchema,
} from '../validators/payment.validator.js';

const router = Router();

function staffBranchScope(options = {}) {
  const scope = branchScope(options);
  return (req, res, next) => {
    if (req.user?.roleName === 'Guest') return next();
    return scope(req, res, next);
  };
}

router.use(authenticate);

router.post(
  '/intents',
  staffBranchScope(),
  authorizeAny('bookings.create', 'billing.write', 'guest.self'),
  validate(createPaymentIntentSchema),
  paymentController.createIntent
);

router.get(
  '/intents/:id',
  staffBranchScope(),
  authorizeAny('bookings.read', 'billing.read', 'guest.self'),
  validate(intentIdParamSchema),
  paymentController.getIntent
);

router.post(
  '/intents/:id/confirm',
  staffBranchScope(),
  authorizeAny('bookings.create', 'bookings.update', 'billing.write', 'guest.self'),
  validate(confirmPaymentIntentSchema),
  paymentController.confirmIntent
);

router.post(
  '/intents/:id/cancel',
  staffBranchScope(),
  authorizeAny('bookings.cancel', 'billing.write', 'guest.self'),
  validate(intentIdParamSchema),
  paymentController.cancelIntent
);

router.post(
  '/intents/:id/refund',
  branchScope(),
  authorize('billing.refund'),
  validate(refundPaymentIntentSchema),
  paymentController.refundIntent
);

registerRouteDocs('/payments/intents', {
  post: {
    tags: ['Payments'],
    summary: 'Create a simulated payment intent with server-computed amount',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Payment intent created' } },
  },
});
registerRouteDocs('/payments/intents/{id}', {
  get: {
    tags: ['Payments'],
    summary: 'Get payment intent status (no raw card data stored)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Payment intent details' } },
  },
});
registerRouteDocs('/payments/intents/{id}/confirm', {
  post: {
    tags: ['Payments'],
    summary: 'Confirm payment intent via simulated card or PayAtHotel guarantee',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Payment outcome and confirmed booking' } },
  },
});
registerRouteDocs('/payments/intents/{id}/cancel', {
  post: {
    tags: ['Payments'],
    summary: 'Cancel a pending simulated payment intent',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Payment intent cancelled' } },
  },
});
registerRouteDocs('/payments/intents/{id}/refund', {
  post: {
    tags: ['Payments'],
    summary: 'Refund a succeeded simulated payment intent',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Refund recorded' } },
  },
});

export default router;
