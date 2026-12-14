import { Router } from 'express';
import * as roomController from '../controllers/room.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  blockParamSchema,
  bulkCreateRoomsSchema,
  cloneRoomSchema,
  createOooBlockSchema,
  createRoomSchema,
  idParamSchema,
  listRoomsQuerySchema,
  transitionStatusSchema,
  updateOooBlockSchema,
  updateRoomSchema,
} from '../validators/room.validator.js';

const router = Router();

router.use(authenticate, branchScope());

router.get('/rack', authorize('rooms.read'), roomController.getRoomRack);
router.get('/', authorize('rooms.read'), validate(listRoomsQuerySchema), roomController.listRooms);
router.post('/', authorize('rooms.write'), validate(createRoomSchema), roomController.createRoom);
router.post(
  '/bulk',
  authorize('rooms.write'),
  validate(bulkCreateRoomsSchema),
  roomController.bulkCreateRooms
);

router.get('/:id', authorize('rooms.read'), validate(idParamSchema), roomController.getRoomById);
router.patch(
  '/:id',
  authorize('rooms.write'),
  validate(updateRoomSchema),
  roomController.updateRoom
);
router.post(
  '/:id/clone',
  authorize('rooms.write'),
  validate(cloneRoomSchema),
  roomController.cloneRoom
);
router.post(
  '/:id/archive',
  authorize('rooms.write'),
  validate(idParamSchema),
  roomController.archiveRoom
);
router.delete(
  '/:id',
  authorize('rooms.write'),
  validate(idParamSchema),
  roomController.archiveRoom
);

router.patch(
  '/:id/status',
  authorize('rooms.status'),
  validate(transitionStatusSchema),
  roomController.changeRoomStatus
);
router.get(
  '/:id/history',
  authorize('rooms.read'),
  validate(idParamSchema),
  roomController.getRoomHistory
);

router.post(
  '/:id/out-of-order',
  authorize('rooms.write'),
  validate(createOooBlockSchema),
  roomController.createOooBlock
);
router.patch(
  '/:id/out-of-order/:blockId',
  authorize('rooms.write'),
  validate(updateOooBlockSchema),
  roomController.updateOooBlock
);
router.delete(
  '/:id/out-of-order/:blockId',
  authorize('rooms.write'),
  validate(blockParamSchema),
  roomController.cancelOooBlock
);

registerRouteDocs('/rooms', {
  get: {
    tags: ['Rooms'],
    summary: 'Search and filter rooms by floor, wing, type, status, or features',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated rooms' } },
  },
  post: {
    tags: ['Rooms'],
    summary: 'Create a physical room',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Room created' } },
  },
});

registerRouteDocs('/rooms/bulk', {
  post: {
    tags: ['Rooms'],
    summary: 'Bulk create sequential rooms on a floor',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Rooms created' } },
  },
});

registerRouteDocs('/rooms/{id}/status', {
  patch: {
    tags: ['Rooms'],
    summary: 'Transition room status via the explicit state machine',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Status transitioned and broadcast via Socket.io' } },
  },
});

registerRouteDocs('/rooms/{id}/out-of-order', {
  post: {
    tags: ['Rooms'],
    summary: 'Create an out-of-order block and update nightly allocations',
    security: [{ bearerAuth: [] }],
    responses: {
      201: { description: 'Out-of-order block created' },
      409: { description: 'Conflicts with existing confirmed bookings' },
    },
  },
});
registerRouteDocs('/rooms/{id}/out-of-order/{blockId}', {
  patch: {
    tags: ['Rooms'],
    summary: 'Update an out-of-order block',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Out-of-order block updated' } },
  },
  delete: {
    tags: ['Rooms'],
    summary: 'Cancel an out-of-order block',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Out-of-order block cancelled' } },
  },
});
registerRouteDocs('/rooms/{id}', {
  get: {
    tags: ['Rooms'],
    summary: 'Get room details by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room details' } },
  },
  patch: {
    tags: ['Rooms'],
    summary: 'Update room details',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room updated' } },
  },
  delete: {
    tags: ['Rooms'],
    summary: 'Delete or deactivate a room',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room deleted' } },
  },
});
registerRouteDocs('/rooms/{id}/archive', {
  post: {
    tags: ['Rooms'],
    summary: 'Archive a room',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room archived' } },
  },
});
registerRouteDocs('/rooms/{id}/clone', {
  post: {
    tags: ['Rooms'],
    summary: 'Clone a room configuration to a new room number',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Room cloned' } },
  },
});

registerRouteDocs('/rooms/{id}/history', {
  get: {
    tags: ['Rooms'],
    summary: 'Get room status changes, stays, and maintenance timeline',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room event timeline' } },
  },
});

registerRouteDocs('/rooms/rack', {
  get: {
    tags: ['Rooms'],
    summary: 'Fetch floor-by-floor Live Room Rack board with flags, bookings, and counts',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room rack board payload' } },
  },
});

export default router;
