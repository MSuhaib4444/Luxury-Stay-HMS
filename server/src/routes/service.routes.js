import { Router } from 'express';
import * as serviceController from '../controllers/service.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  authenticate,
  authorize,
  authorizeAny,
  branchScope,
  optionalAuthenticate,
  requireStaff,
} from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import {
  createCatalogItemSchema,
  createRequestSchema,
  createWakeUpSchema,
  listCatalogQuerySchema,
  listRequestsQuerySchema,
  nowScanBodySchema,
  rateServiceSchema,
  reorderCatalogSchema,
  transitionRequestSchema,
  transportDispatchSchema,
  updateCatalogItemSchema,
  updateWakeUpStatusSchema,
} from '../validators/service.validator.js';

const router = Router();

router.get(
  '/catalogue',
  optionalAuthenticate,
  validate(listCatalogQuerySchema),
  serviceController.listCatalog
);

router.get(
  '/requests',
  authenticate,
  authorizeAny('services.read', 'guest.self'),
  validate(listRequestsQuerySchema),
  serviceController.listRequests
);

router.post(
  '/requests',
  authenticate,
  authorizeAny('services.write', 'guest.self'),
  validate(createRequestSchema),
  serviceController.createRequest
);

router.post(
  '/requests/:requestId/transition',
  authenticate,
  authorizeAny('services.write', 'guest.self'),
  validate(transitionRequestSchema),
  serviceController.transitionRequest
);

router.post(
  '/requests/:requestId/rate',
  authenticate,
  authorizeAny('services.read', 'services.write', 'guest.self'),
  validate(rateServiceSchema),
  serviceController.rateRequest
);

router.get(
  '/wake-up-calls',
  authenticate,
  authorizeAny('services.read', 'checkin.execute', 'guest.self'),
  serviceController.listWakeUpCalls
);

router.post(
  '/wake-up-calls',
  authenticate,
  authorizeAny('services.write', 'checkin.execute', 'guest.self'),
  validate(createWakeUpSchema),
  serviceController.scheduleWakeUpCall
);

router.use(authenticate, requireStaff);

router.post(
  '/catalogue',
  authorize('services.manage'),
  upload.single('image'),
  branchScope({ bodyKey: 'branchId' }),
  validate(createCatalogItemSchema),
  serviceController.createCatalogItem
);

router.post(
  '/catalogue/reorder',
  branchScope({ bodyKey: 'branchId' }),
  authorize('services.manage'),
  validate(reorderCatalogSchema),
  serviceController.reorderCatalog
);

router.patch(
  '/catalogue/:itemId',
  authorize('services.manage'),
  upload.single('image'),
  validate(updateCatalogItemSchema),
  serviceController.updateCatalogItem
);

router.patch(
  '/requests/:requestId/transport',
  authorize('services.write'),
  validate(transportDispatchSchema),
  serviceController.updateTransport
);

router.patch(
  '/wake-up-calls/:wakeUpId/status',
  authorizeAny('services.write', 'checkin.execute'),
  validate(updateWakeUpStatusSchema),
  serviceController.updateWakeUpStatus
);

router.post(
  '/wake-up-calls/process-due',
  branchScope({ bodyKey: 'branchId' }),
  authorizeAny('services.write', 'checkin.execute'),
  validate(nowScanBodySchema),
  serviceController.processDueWakeUpCalls
);

router.post(
  '/occasions/generate',
  branchScope({ bodyKey: 'branchId' }),
  authorizeAny('services.manage', 'services.write'),
  validate(nowScanBodySchema),
  serviceController.generateOccasionRequests
);

registerRouteDocs('/services/catalogue', {
  get: {
    tags: ['GuestServices'],
    summary: 'List service catalogue items per branch with real-time availability hours status',
    responses: { 200: { description: 'Catalogue retrieved' } },
  },
  post: {
    tags: ['GuestServices'],
    summary: 'Create a service catalogue item (managers only)',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Service item created' } },
  },
});
registerRouteDocs('/services/catalogue/reorder', {
  post: {
    tags: ['GuestServices'],
    summary: 'Reorder service catalogue items',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Catalogue reordered' } },
  },
});
registerRouteDocs('/services/catalogue/{itemId}', {
  patch: {
    tags: ['GuestServices'],
    summary: 'Update a service catalogue item',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Service item updated' } },
  },
});
registerRouteDocs('/services/requests', {
  get: {
    tags: ['GuestServices'],
    summary: 'List department/guest service requests',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Requests retrieved' } },
  },
  post: {
    tags: ['GuestServices'],
    summary: 'Place a guest or staff service order (in-house required for chargeable items)',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Service request submitted' } },
  },
});
registerRouteDocs('/services/requests/{requestId}/transition', {
  post: {
    tags: ['GuestServices'],
    summary: 'Transition service request status (and auto-post to folio when delivered)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Request transitioned' } },
  },
});
registerRouteDocs('/services/requests/{requestId}/transport', {
  patch: {
    tags: ['GuestServices'],
    summary: 'Update transport dispatch details for a service request',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Transport details updated' } },
  },
});
registerRouteDocs('/services/requests/{requestId}/rate', {
  post: {
    tags: ['GuestServices'],
    summary: 'Rate a delivered service request',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Service request rated' } },
  },
});
registerRouteDocs('/services/wake-up-calls', {
  get: {
    tags: ['GuestServices'],
    summary: 'List scheduled wake-up calls',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Wake-up calls retrieved' } },
  },
  post: {
    tags: ['GuestServices'],
    summary: 'Schedule a wake-up call for an in-house stay',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Wake-up call scheduled' } },
  },
});
registerRouteDocs('/services/wake-up-calls/{wakeUpId}/status', {
  patch: {
    tags: ['GuestServices'],
    summary: 'Update wake-up call status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Wake-up call updated' } },
  },
});
registerRouteDocs('/services/wake-up-calls/process-due', {
  post: {
    tags: ['GuestServices'],
    summary: 'Process due wake-up calls',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Due wake-up calls processed' } },
  },
});
registerRouteDocs('/services/occasions/generate', {
  post: {
    tags: ['GuestServices'],
    summary: 'Generate special occasion service requests for upcoming birthdays/anniversaries',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Occasion requests generated' } },
  },
});

export default router;
