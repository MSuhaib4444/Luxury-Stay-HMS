import { Router } from 'express';
import * as maintController from '../controllers/maintenance.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  authenticate,
  authorize,
  authorizeAny,
  branchScope,
  requireStaff,
} from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import {
  assignTicketSchema,
  commentSchema,
  createTicketSchema,
  listTicketsQuerySchema,
  preventiveRunDueSchema,
  preventiveScheduleCreateSchema,
  reportsQuerySchema,
  roomImpactSchema,
  slaScanSchema,
  suggestTechQuerySchema,
  ticketIdParamSchema,
  transitionTicketSchema,
  workLogSchema,
} from '../validators/maintenance.validator.js';

const router = Router();

router.get(
  '/tickets',
  authenticate,
  authorizeAny('maintenance.read', 'guest.self'),
  validate(listTicketsQuerySchema),
  maintController.listTickets
);

router.post(
  '/tickets',
  authenticate,
  authorizeAny('maintenance.write', 'guest.self'),
  upload.array('photos', 5),
  validate(createTicketSchema),
  maintController.createTicket
);

router.get(
  '/tickets/:ticketId',
  authenticate,
  authorizeAny('maintenance.read', 'guest.self'),
  validate(ticketIdParamSchema),
  maintController.getTicket
);

router.post(
  '/tickets/:ticketId/comments',
  authenticate,
  authorizeAny('maintenance.read', 'maintenance.write', 'guest.self'),
  validate(commentSchema),
  maintController.addComment
);

router.post(
  '/tickets/:ticketId/photos',
  authenticate,
  authorizeAny('maintenance.write', 'guest.self'),
  validate(ticketIdParamSchema),
  upload.array('photos', 5),
  maintController.uploadPhotos
);

router.use(authenticate, requireStaff);

router.get(
  '/technicians/suggest',
  branchScope({ queryKey: 'branchId' }),
  authorize('maintenance.read'),
  validate(suggestTechQuerySchema),
  maintController.suggestTechnicians
);

router.post(
  '/tickets/:ticketId/assign',
  authorizeAny('maintenance.write', 'maintenance.verify'),
  validate(assignTicketSchema),
  maintController.assignTicket
);

router.post(
  '/tickets/:ticketId/transition',
  authorize('maintenance.write'),
  validate(transitionTicketSchema),
  maintController.transitionStatus
);

router.post(
  '/tickets/:ticketId/room-impact',
  authorize('maintenance.write'),
  validate(roomImpactSchema),
  maintController.applyRoomImpact
);

router.post(
  '/tickets/:ticketId/work-log',
  authorize('maintenance.write'),
  validate(workLogSchema),
  maintController.addWorkLog
);

router.post(
  '/jobs/sla-scan',
  branchScope({ bodyKey: 'branchId' }),
  authorize('maintenance.verify'),
  validate(slaScanSchema),
  maintController.runSlaScan
);

router.get(
  '/schedules',
  branchScope({ queryKey: 'branchId' }),
  authorize('maintenance.read'),
  maintController.listSchedules
);

router.post(
  '/schedules',
  branchScope({ bodyKey: 'branchId' }),
  authorize('maintenance.verify'),
  validate(preventiveScheduleCreateSchema),
  maintController.createSchedule
);

router.post(
  '/schedules/run-due',
  branchScope({ bodyKey: 'branchId' }),
  authorize('maintenance.verify'),
  validate(preventiveRunDueSchema),
  maintController.runDueSchedules
);

router.get(
  '/reports',
  branchScope({ queryKey: 'branchId' }),
  authorize('maintenance.read'),
  validate(reportsQuerySchema),
  maintController.getReports
);

registerRouteDocs('/maintenance/tickets', {
  get: {
    tags: ['Maintenance'],
    summary: 'List maintenance tickets with branch/role isolation and filters',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Tickets retrieved' } },
  },
  post: {
    tags: ['Maintenance'],
    summary: 'Create maintenance ticket (guest, staff, or housekeeping)',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Ticket created' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}', {
  get: {
    tags: ['Maintenance'],
    summary: 'Get maintenance ticket details',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Ticket details' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}/assign', {
  post: {
    tags: ['Maintenance'],
    summary: 'Assign maintenance ticket to a technician',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Ticket assigned' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}/transition', {
  post: {
    tags: ['Maintenance'],
    summary: 'Transition maintenance ticket status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Ticket transitioned' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}/room-impact', {
  post: {
    tags: ['Maintenance'],
    summary: 'Update room impact (Maintenance / Out of Order / Ready) for a ticket',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room impact applied' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}/work-log', {
  post: {
    tags: ['Maintenance'],
    summary: 'Log technician work hours, parts, and cost on a ticket',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Work log added' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}/comments', {
  post: {
    tags: ['Maintenance'],
    summary: 'Add a comment to a maintenance ticket',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Comment added' } },
  },
});
registerRouteDocs('/maintenance/tickets/{ticketId}/photos', {
  post: {
    tags: ['Maintenance'],
    summary: 'Upload photos to a maintenance ticket',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Photos uploaded' } },
  },
});
registerRouteDocs('/maintenance/technicians/suggest', {
  get: {
    tags: ['Maintenance'],
    summary: 'Suggest available technicians for a ticket by workload/skills',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Suggested technicians' } },
  },
});
registerRouteDocs('/maintenance/schedules', {
  get: {
    tags: ['Maintenance'],
    summary: 'List preventive maintenance schedules',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Schedules retrieved' } },
  },
  post: {
    tags: ['Maintenance'],
    summary: 'Create a preventive maintenance schedule',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Schedule created' } },
  },
});
registerRouteDocs('/maintenance/schedules/run-due', {
  post: {
    tags: ['Maintenance'],
    summary: 'Generate tickets for due preventive maintenance schedules',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Due schedules executed' } },
  },
});
registerRouteDocs('/maintenance/jobs/sla-scan', {
  post: {
    tags: ['Maintenance'],
    summary: 'Scan open maintenance tickets for SLA breaches',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'SLA scan completed' } },
  },
});
registerRouteDocs('/maintenance/reports', {
  get: {
    tags: ['Maintenance'],
    summary:
      'Maintenance KPIs, average resolution, category/room breakdown, cost per month, and SLA compliance',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reports retrieved' } },
  },
});

export default router;
