import { Router } from 'express';
import * as guestController from '../controllers/guest.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  addNoteSchema,
  createGuestSchema,
  guestIdParamSchema,
  listGuestsQuerySchema,
  mergeGuestsSchema,
  revealIdSchema,
  updateGuestSchema,
} from '../validators/guest.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize('guests.read'), validate(listGuestsQuerySchema), guestController.list);
router.post('/', authorize('guests.write'), validate(createGuestSchema), guestController.create);
router.get('/duplicates', authorize('guests.read'), guestController.duplicates);
router.post(
  '/merge',
  authorize('guests.merge'),
  validate(mergeGuestsSchema),
  guestController.merge
);

router.get('/:id', authorize('guests.read'), validate(guestIdParamSchema), guestController.getById);
router.patch(
  '/:id',
  authorize('guests.write'),
  validate(updateGuestSchema),
  guestController.update
);
router.post(
  '/:id/notes',
  authorize('guests.write'),
  validate(addNoteSchema),
  guestController.addNote
);
router.post(
  '/:id/reveal-id',
  authorize('guests.reveal_id'),
  validate(revealIdSchema),
  guestController.revealId
);
router.get(
  '/:id/export',
  authorize('guests.read'),
  validate(guestIdParamSchema),
  guestController.exportData
);

registerRouteDocs('/guests', {
  get: {
    tags: ['Guests'],
    summary: 'List and search guest profiles',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated guests list' } },
  },
  post: {
    tags: ['Guests'],
    summary: 'Quick-create a walk-in guest profile',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Guest profile created' } },
  },
});
registerRouteDocs('/guests/merge', {
  post: {
    tags: ['Guests'],
    summary: 'Preview or execute merging duplicate guest profiles',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Merge preview or completed merge' } },
  },
});
registerRouteDocs('/guests/duplicates', {
  get: {
    tags: ['Guests'],
    summary: 'Find potential duplicate guest profiles',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Duplicate guest candidates' } },
  },
});
registerRouteDocs('/guests/{id}', {
  get: {
    tags: ['Guests'],
    summary: 'Get guest profile by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest profile' } },
  },
  patch: {
    tags: ['Guests'],
    summary: 'Update guest profile',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest profile updated' } },
  },
});
registerRouteDocs('/guests/{id}/notes', {
  post: {
    tags: ['Guests'],
    summary: 'Add internal staff note to guest profile',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Note added' } },
  },
});
registerRouteDocs('/guests/{id}/reveal-id', {
  post: {
    tags: ['Guests'],
    summary: 'Reveal masked guest ID document number (audited)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Revealed ID document' } },
  },
});
registerRouteDocs('/guests/{id}/export', {
  get: {
    tags: ['Guests'],
    summary: 'Export guest profile data',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest data export' } },
  },
});

export default router;
