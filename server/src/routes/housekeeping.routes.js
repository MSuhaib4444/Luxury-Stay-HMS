import { Router } from 'express';
import * as hkController from '../controllers/housekeeping.controller.js';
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
  assignTasksSchema,
  attendanceSchema,
  autoBalanceSchema,
  boardQuerySchema,
  checklistTemplateSchema,
  createTaskSchema,
  deepCleanScheduleSchema,
  finishTaskSchema,
  inspectTaskSchema,
  lostFoundCreateSchema,
  lostFoundUpdateStatusSchema,
  makeUpRoomSchema,
  metricsQuerySchema,
  progressTaskSchema,
  reportIssueSchema,
  skipDndSchema,
  startTaskSchema,
  supplyAdjustSchema,
  supplyUpsertSchema,
  taskIdParamSchema,
  toggleDndSchema,
} from '../validators/housekeeping.validator.js';

const router = Router();

router.post(
  '/make-up-room',
  authenticate,
  authorizeAny('guest.self', 'housekeeping.write', 'bookings.update'),
  validate(makeUpRoomSchema),
  hkController.makeUpRoomRequest
);

router.use(authenticate, requireStaff);

router.get(
  '/board',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  validate(boardQuerySchema),
  hkController.getBoard
);

router.get(
  '/tasks',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  validate(boardQuerySchema),
  hkController.listTasks
);

router.post(
  '/tasks',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  validate(createTaskSchema),
  hkController.createTask
);

router.post(
  '/tasks/assign',
  authorize('housekeeping.inspect'),
  validate(assignTasksSchema),
  hkController.assignTasks
);

router.post(
  '/tasks/auto-balance',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  validate(autoBalanceSchema),
  hkController.autoBalance
);

router.get(
  '/tasks/:taskId',
  authorize('housekeeping.read'),
  validate(taskIdParamSchema),
  hkController.getTask
);

router.post(
  '/tasks/:taskId/start',
  authorize('housekeeping.write'),
  validate(startTaskSchema),
  hkController.startTask
);

router.patch(
  '/tasks/:taskId/progress',
  authorize('housekeeping.write'),
  validate(progressTaskSchema),
  hkController.updateProgress
);

router.post(
  '/tasks/:taskId/photos',
  authorize('housekeeping.write'),
  validate(taskIdParamSchema),
  upload.array('photos', 5),
  hkController.uploadPhotos
);

router.post(
  '/tasks/:taskId/finish',
  authorize('housekeeping.write'),
  validate(finishTaskSchema),
  hkController.finishTask
);

router.post(
  '/tasks/:taskId/skip-dnd',
  authorize('housekeeping.write'),
  validate(skipDndSchema),
  hkController.skipDndTask
);

router.post(
  '/tasks/:taskId/inspect',
  authorize('housekeeping.inspect'),
  validate(inspectTaskSchema),
  hkController.inspectTask
);

router.post(
  '/tasks/:taskId/report-issue',
  authorize('housekeeping.write'),
  upload.array('photos', 4),
  validate(reportIssueSchema),
  hkController.reportIssue
);

router.patch(
  '/rooms/:roomId/dnd',
  authorizeAny('housekeeping.write', 'rooms.status', 'bookings.update'),
  validate(toggleDndSchema),
  hkController.toggleRoomDnd
);

router.post(
  '/staff/attendance',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  validate(attendanceSchema),
  hkController.markAttendance
);

router.get(
  '/checklists',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  hkController.listChecklists
);

router.post(
  '/checklists',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  validate(checklistTemplateSchema),
  hkController.upsertChecklist
);

router.get(
  '/schedules',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  hkController.listSchedules
);

router.post(
  '/schedules',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  validate(deepCleanScheduleSchema),
  hkController.createSchedule
);

router.post(
  '/schedules/run-due',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  hkController.runDueSchedules
);

router.post(
  '/jobs/stayover',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  hkController.runStayoverGeneration
);

router.get(
  '/supplies',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  hkController.listSupplies
);

router.post(
  '/supplies',
  branchScope({ bodyKey: 'branchId' }),
  authorize('housekeeping.inspect'),
  validate(supplyUpsertSchema),
  hkController.upsertSupply
);

router.patch(
  '/supplies/:supplyId/adjust',
  authorize('housekeeping.inspect'),
  validate(supplyAdjustSchema),
  hkController.adjustSupply
);

router.get(
  '/lost-found',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  hkController.listLostFound
);

router.post(
  '/lost-found',
  authorize('housekeeping.write'),
  upload.array('photos', 4),
  branchScope({ bodyKey: 'branchId' }),
  validate(lostFoundCreateSchema),
  hkController.createLostFound
);

router.patch(
  '/lost-found/:itemId/status',
  authorize('housekeeping.inspect'),
  validate(lostFoundUpdateStatusSchema),
  hkController.updateLostFoundStatus
);

router.get(
  '/metrics',
  branchScope({ queryKey: 'branchId' }),
  authorize('housekeeping.read'),
  validate(metricsQuerySchema),
  hkController.getMetrics
);

registerRouteDocs('/housekeeping/board', {
  get: {
    tags: ['Housekeeping'],
    summary: 'Get housekeeping supervisor board, tasks, and staff availability',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Board retrieved' } },
  },
});
registerRouteDocs('/housekeeping/tasks', {
  get: {
    tags: ['Housekeeping'],
    summary: 'List housekeeping tasks (housekeepers see only own assigned tasks)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Tasks retrieved' } },
  },
  post: {
    tags: ['Housekeeping'],
    summary: 'Create a housekeeping task',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Task created' } },
  },
});
registerRouteDocs('/housekeeping/tasks/assign', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Assign housekeeping tasks to staff',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Tasks assigned' } },
  },
});
registerRouteDocs('/housekeeping/tasks/auto-balance', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Auto-balance unassigned housekeeping tasks across available staff',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Tasks auto-balanced' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}', {
  get: {
    tags: ['Housekeeping'],
    summary: 'Get housekeeping task details',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Task details' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/start', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Start a housekeeping task (Dirty -> Cleaning)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Task started' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/progress', {
  patch: {
    tags: ['Housekeeping'],
    summary: 'Update checklist progress on a housekeeping task',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Progress updated' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/photos', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Upload completion/inspection photos for a housekeeping task',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Photos uploaded' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/finish', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Finish a housekeeping task for supervisor inspection',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Task finished' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/inspect', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Supervisor pass or reject completed task',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Task inspected' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/skip-dnd', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Skip a housekeeping task due to Do Not Disturb',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Task skipped for DND' } },
  },
});
registerRouteDocs('/housekeeping/tasks/{taskId}/report-issue', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Report a maintenance issue directly from a housekeeping task',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Maintenance issue reported' } },
  },
});
registerRouteDocs('/housekeeping/rooms/{roomId}/dnd', {
  patch: {
    tags: ['Housekeeping'],
    summary: 'Toggle room Do Not Disturb status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'DND status updated' } },
  },
});
registerRouteDocs('/housekeeping/make-up-room', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Request make-up-room service',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Make-up-room task created' } },
  },
});
registerRouteDocs('/housekeeping/staff/attendance', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Record housekeeping staff shift attendance',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Attendance recorded' } },
  },
});
registerRouteDocs('/housekeeping/checklists', {
  get: {
    tags: ['Housekeeping'],
    summary: 'List housekeeping checklist templates',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Checklists retrieved' } },
  },
  post: {
    tags: ['Housekeeping'],
    summary: 'Create or update a housekeeping checklist template',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Checklist saved' } },
  },
});
registerRouteDocs('/housekeeping/supplies', {
  get: {
    tags: ['Housekeeping'],
    summary: 'List housekeeping supply inventory',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Supplies retrieved' } },
  },
  post: {
    tags: ['Housekeeping'],
    summary: 'Create a housekeeping supply item',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Supply item created' } },
  },
});
registerRouteDocs('/housekeeping/supplies/{supplyId}/adjust', {
  patch: {
    tags: ['Housekeeping'],
    summary: 'Adjust housekeeping supply stock level',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Supply adjusted' } },
  },
});
registerRouteDocs('/housekeeping/lost-found', {
  get: {
    tags: ['Housekeeping'],
    summary: 'List lost & found items',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Lost & found items' } },
  },
  post: {
    tags: ['Housekeeping'],
    summary: 'Log a lost & found item',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Lost & found item logged' } },
  },
});
registerRouteDocs('/housekeeping/lost-found/{itemId}/status', {
  patch: {
    tags: ['Housekeeping'],
    summary: 'Update lost & found item status',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Lost & found status updated' } },
  },
});
registerRouteDocs('/housekeeping/schedules', {
  get: {
    tags: ['Housekeeping'],
    summary: 'List recurring housekeeping schedules',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Schedules retrieved' } },
  },
  post: {
    tags: ['Housekeeping'],
    summary: 'Create a recurring housekeeping schedule',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Schedule created' } },
  },
});
registerRouteDocs('/housekeeping/schedules/run-due', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Run due recurring housekeeping schedules',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Due schedules executed' } },
  },
});
registerRouteDocs('/housekeeping/jobs/stayover', {
  post: {
    tags: ['Housekeeping'],
    summary: 'Generate stayover housekeeping tasks for occupied rooms',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Stayover tasks generated' } },
  },
});
registerRouteDocs('/housekeeping/metrics', {
  get: {
    tags: ['Housekeeping'],
    summary: 'Get housekeeping performance and SLA metrics',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Housekeeping metrics' } },
  },
});

export default router;
