import { Router } from 'express';
import * as portalController from '../controllers/portal.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import {
  bookingIdParamSchema,
  createDataRequestSchema,
  createFolioPaymentIntentSchema,
  exportPortalPrivacySchema,
  invoiceIdParamSchema,
  listPortalStaysSchema,
  preCheckInSchema,
  updatePortalConsentsSchema,
  updatePortalProfileSchema,
} from '../validators/portal.validator.js';

const router = Router();

router.use(authenticate);
router.use(authorize('guest.self'));

router.get('/dashboard', portalController.getDashboard);
router.get('/stays', validate(listPortalStaysSchema), portalController.listStays);
router.get('/stays/:id', validate(bookingIdParamSchema), portalController.getStayDetail);
router.post('/upload-id', upload.single('document'), portalController.uploadIdDocument);
router.post(
  '/stays/:id/pre-checkin',
  validate(preCheckInSchema),
  portalController.submitPreCheckIn
);
router.get(
  '/stays/:id/confirmation-pdf',
  validate(bookingIdParamSchema),
  portalController.downloadConfirmationPdf
);

router.get('/billing', portalController.listBilling);
router.post(
  '/folios/:id/payment-intent',
  validate(createFolioPaymentIntentSchema),
  portalController.createFolioPaymentIntent
);
router.get(
  '/invoices/:id/pdf',
  validate(invoiceIdParamSchema),
  portalController.downloadInvoicePdf
);

router.get('/feedback', portalController.listFeedback);
router.get('/profile', portalController.getProfile);
router.patch('/profile', validate(updatePortalProfileSchema), portalController.updateProfile);

router.get('/privacy', portalController.getPrivacyOverview);
router.patch(
  '/privacy/consents',
  validate(updatePortalConsentsSchema),
  portalController.updatePrivacyConsents
);
router.get(
  '/privacy/export',
  validate(exportPortalPrivacySchema),
  portalController.exportPrivacyData
);
router.post(
  '/privacy/requests',
  validate(createDataRequestSchema),
  portalController.createPrivacyRequest
);

registerRouteDocs('/portal/dashboard', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Guest portal overview with next stay, loyalty ring progress and member offers',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Portal overview payload' } },
  },
});
registerRouteDocs('/portal/stays', {
  get: {
    tags: ['Guest Portal'],
    summary: 'List guest stays (upcoming, in-house, past, cancelled)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest stays list' } },
  },
});
registerRouteDocs('/portal/stays/{id}', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Get guest stay details',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest stay detail' } },
  },
});
registerRouteDocs('/portal/stays/{id}/confirmation-pdf', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Download stay confirmation PDF',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Confirmation PDF' } },
  },
});
registerRouteDocs('/portal/stays/{id}/pre-checkin', {
  post: {
    tags: ['Guest Portal'],
    summary: 'Complete digital pre-check-in with arrival time, ID document and signed registration',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Pre-check-in marked ready for reception' } },
  },
});
registerRouteDocs('/portal/upload-id', {
  post: {
    tags: ['Guest Portal'],
    summary: 'Upload guest ID document for digital pre-check-in',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'ID document uploaded' } },
  },
});
registerRouteDocs('/portal/billing', {
  get: {
    tags: ['Guest Portal'],
    summary: 'List guest folios and invoices',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest billing summary' } },
  },
});
registerRouteDocs('/portal/folios/{id}/payment-intent', {
  post: {
    tags: ['Guest Portal'],
    summary: 'Create server-enforced PaymentIntent for settling own guest folio',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Payment intent created' } },
  },
});
registerRouteDocs('/portal/invoices/{id}/pdf', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Download own invoice PDF',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Invoice PDF' } },
  },
});
registerRouteDocs('/portal/feedback', {
  get: {
    tags: ['Guest Portal'],
    summary: 'List guest own feedback submissions',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest feedback list' } },
  },
});
registerRouteDocs('/portal/profile', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Get authenticated guest profile',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest profile' } },
  },
  patch: {
    tags: ['Guest Portal'],
    summary: 'Update authenticated guest profile',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest profile updated' } },
  },
});
registerRouteDocs('/portal/privacy', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Get guest GDPR privacy consents and data requests',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Privacy settings and requests' } },
  },
});
registerRouteDocs('/portal/privacy/consents', {
  patch: {
    tags: ['Guest Portal'],
    summary: 'Update guest marketing/privacy consents',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Consents updated' } },
  },
});
registerRouteDocs('/portal/privacy/export', {
  get: {
    tags: ['Guest Portal'],
    summary: 'Export guest personal data (GDPR)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Personal data export' } },
  },
});
registerRouteDocs('/portal/privacy/requests', {
  post: {
    tags: ['Guest Portal'],
    summary: 'Submit a GDPR data subject request (erasure/rectification/export)',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Privacy request created' } },
  },
});

export default router;
