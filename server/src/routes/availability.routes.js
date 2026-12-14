import { Router } from 'express';
import * as roomController from '../controllers/room.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  availabilitySearchQuerySchema,
  roomAvailabilityQuerySchema,
} from '../validators/room.validator.js';

const router = Router();

router.get('/', validate(availabilitySearchQuerySchema), roomController.searchAvailability);

router.get(
  '/rooms',
  authenticate,
  authorize('rooms.read'),
  branchScope({ queryKey: 'branchId' }),
  validate(roomAvailabilityQuerySchema),
  roomController.listAvailableRooms
);

registerRouteDocs('/availability', {
  get: {
    tags: ['Availability'],
    summary: 'Search available room types and remaining counts for branch dates and occupancy',
    responses: { 200: { description: 'Available room types with remaining counts' } },
  },
});

registerRouteDocs('/availability/rooms', {
  get: {
    tags: ['Availability'],
    summary: 'List individual Ready or Available rooms free for assignment in a date range',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Assignable rooms' } },
  },
});

export default router;
