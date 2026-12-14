import { Router } from 'express';
import * as roomController from '../controllers/room.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import {
  createRoomTypeSchema,
  idParamSchema,
  listRoomTypesQuerySchema,
  updateRoomTypeSchema,
} from '../validators/room.validator.js';

const router = Router();

router.use(authenticate, branchScope());

router.post(
  '/gallery',
  authorize('rooms.write'),
  upload.single('image'),
  roomController.uploadRoomTypeGallery
);

router.get(
  '/',
  authorize('rooms.read'),
  validate(listRoomTypesQuerySchema),
  roomController.listRoomTypes
);
router.post(
  '/',
  authorize('rooms.write'),
  validate(createRoomTypeSchema),
  roomController.createRoomType
);
router.get(
  '/:id',
  authorize('rooms.read'),
  validate(idParamSchema),
  roomController.getRoomTypeById
);
router.patch(
  '/:id',
  authorize('rooms.write'),
  validate(updateRoomTypeSchema),
  roomController.updateRoomType
);
router.delete(
  '/:id',
  authorize('rooms.write'),
  validate(idParamSchema),
  roomController.deleteOrArchiveRoomType
);

registerRouteDocs('/room-types', {
  get: {
    tags: ['RoomTypes'],
    summary: 'List room types for the scoped branch',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room type list' } },
  },
  post: {
    tags: ['RoomTypes'],
    summary: 'Create a room type',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Room type created' } },
  },
});

registerRouteDocs('/room-types/{id}', {
  get: {
    tags: ['RoomTypes'],
    summary: 'Get room type details by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room type details' } },
  },
  patch: {
    tags: ['RoomTypes'],
    summary: 'Update a room type',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room type updated' } },
  },
  delete: {
    tags: ['RoomTypes'],
    summary: 'Delete unused room type or archive when rooms reference it',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room type deleted or archived' } },
  },
});

registerRouteDocs('/room-types/gallery', {
  post: {
    tags: ['RoomTypes'],
    summary: 'Upload an image for a room type gallery',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Uploaded image URL' } },
  },
});

export default router;
