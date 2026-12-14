import * as hkService from '../services/housekeeping.service.js';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const getBoard = asyncHandler(async (req, res) => {
  const data = await hkService.getBoard({ req, query: req.query });
  res.json({ success: true, data, message: 'Housekeeping board retrieved' });
});

export const listTasks = asyncHandler(async (req, res) => {
  const data = await hkService.listTasks({ req, query: req.query });
  res.json({ success: true, data, message: 'Housekeeping tasks retrieved' });
});

export const createTask = asyncHandler(async (req, res) => {
  const result = await hkService.createTask({
    req,
    ...req.body,
  });
  res.status(result.created ? 201 : 200).json({
    success: true,
    data: result.task,
    message: result.created ? 'Housekeeping task created' : 'Existing housekeeping task reused',
  });
});

export const getTask = asyncHandler(async (req, res) => {
  const data = await hkService.getTaskById({ req, taskId: req.params.taskId });
  res.json({ success: true, data, message: 'Housekeeping task retrieved' });
});

export const assignTasks = asyncHandler(async (req, res) => {
  const items = await hkService.assignTasks({
    req,
    taskIds: req.body.taskIds,
    assignedTo: req.body.assignedTo ?? null,
  });
  res.json({ success: true, data: { items }, message: 'Housekeeping tasks assigned' });
});

export const autoBalance = asyncHandler(async (req, res) => {
  const data = await hkService.autoBalanceTasks({
    req,
    branchId: req.body?.branchId,
    taskIds: req.body?.taskIds || null,
  });
  res.json({ success: true, data, message: 'Housekeeping tasks balanced across staff' });
});

export const markAttendance = asyncHandler(async (req, res) => {
  const data = await hkService.markStaffAttendance({
    req,
    branchId: req.body.branchId,
    staffId: req.body.staffId,
    status: req.body.status,
    date: req.body.date || null,
    reason: req.body.reason || '',
  });
  res.json({ success: true, data, message: 'Housekeeper attendance updated' });
});

export const startTask = asyncHandler(async (req, res) => {
  const data = await hkService.startTask({
    req,
    taskId: req.params.taskId,
    overrideDnd: Boolean(req.body?.overrideDnd),
  });
  res.json({ success: true, data, message: 'Housekeeping task started' });
});

export const updateProgress = asyncHandler(async (req, res) => {
  const data = await hkService.updateTaskProgress({
    req,
    taskId: req.params.taskId,
    checklist: req.body.checklist,
    notes: req.body.notes,
  });
  res.json({ success: true, data, message: 'Checklist and notes saved' });
});

export const uploadPhotos = asyncHandler(async (req, res) => {
  const data = await hkService.addTaskPhotos({
    req,
    taskId: req.params.taskId,
    files: req.files || [],
    caption: req.body?.caption || '',
  });
  res.status(201).json({ success: true, data, message: 'Task photos uploaded' });
});

export const finishTask = asyncHandler(async (req, res) => {
  const data = await hkService.finishTask({
    req,
    taskId: req.params.taskId,
    notes: req.body?.notes,
    consumables: req.body?.consumables || null,
  });
  res.json({ success: true, data, message: 'Task completed and queued for inspection' });
});

export const skipDndTask = asyncHandler(async (req, res) => {
  const data = await hkService.skipDndTask({
    req,
    taskId: req.params.taskId,
    reason: req.body?.reason,
  });
  res.json({ success: true, data, message: 'Task skipped due to Do Not Disturb' });
});

export const inspectTask = asyncHandler(async (req, res) => {
  const data = await hkService.inspectTask({
    req,
    taskId: req.params.taskId,
    decision: req.body.decision,
    comment: req.body.comment,
  });
  res.json({
    success: true,
    data,
    message:
      req.body.decision === 'Pass'
        ? 'Room inspected and marked Ready'
        : 'Task sent back for rework',
  });
});

export const reportIssue = asyncHandler(async (req, res) => {
  const data = await hkService.reportMaintenanceIssue({
    req,
    taskId: req.params.taskId,
    title: req.body.title,
    description: req.body.description,
    category: req.body.category,
    severity: req.body.severity,
    roomOutOfOrder: req.body.roomOutOfOrder,
    files: req.files || [],
  });
  res.status(201).json({ success: true, data, message: 'Maintenance issue ticket draft created' });
});

export const toggleRoomDnd = asyncHandler(async (req, res) => {
  const data = await hkService.toggleRoomDnd({
    req,
    roomId: req.params.roomId,
    doNotDisturb: req.body.doNotDisturb,
  });
  res.json({ success: true, data, message: 'Room Do Not Disturb status updated' });
});

export const makeUpRoomRequest = asyncHandler(async (req, res) => {
  const result = await hkService.createMakeUpRoomRequest({
    req,
    roomId: req.body.roomId || null,
    bookingId: req.body.bookingId || null,
    notes: req.body.notes || '',
  });
  res.status(result.created ? 201 : 200).json({
    success: true,
    data: result.task,
    message: 'Make Up Room request registered',
  });
});

export const listChecklists = asyncHandler(async (req, res) => {
  const items = await hkService.listChecklistTemplates({ req, branchId: req.query.branchId });
  res.json({ success: true, data: { items }, message: 'Checklist templates retrieved' });
});

export const upsertChecklist = asyncHandler(async (req, res) => {
  const data = await hkService.upsertChecklistTemplate({ req, body: req.body });
  res.status(201).json({ success: true, data, message: 'Checklist template saved' });
});

export const listSchedules = asyncHandler(async (req, res) => {
  const items = await hkService.listDeepCleanSchedules({ req, branchId: req.query.branchId });
  res.json({ success: true, data: { items }, message: 'Deep clean schedules retrieved' });
});

export const createSchedule = asyncHandler(async (req, res) => {
  const data = await hkService.createDeepCleanSchedule({ req, body: req.body });
  res.status(201).json({ success: true, data, message: 'Deep clean schedule created' });
});

export const runDueSchedules = asyncHandler(async (req, res) => {
  const data = await hkService.runDueDeepCleanSchedules({ req, branchId: req.body?.branchId });
  res.json({ success: true, data, message: 'Due deep clean schedules processed' });
});

export const runStayoverGeneration = asyncHandler(async (req, res) => {
  const data = await hkService.generateDailyStayoverTasks({ req, branchId: req.body?.branchId });
  res.json({ success: true, data, message: 'Daily stay-over tasks generated' });
});

export const listSupplies = asyncHandler(async (req, res) => {
  const items = await hkService.listSupplies({ req, branchId: req.query.branchId });
  res.json({ success: true, data: { items }, message: 'Housekeeping supplies retrieved' });
});

export const upsertSupply = asyncHandler(async (req, res) => {
  const data = await hkService.upsertSupplyItem({ req, body: req.body });
  res.status(201).json({ success: true, data, message: 'Supply item saved' });
});

export const adjustSupply = asyncHandler(async (req, res) => {
  const data = await hkService.adjustSupplyStock({
    req,
    supplyId: req.params.supplyId,
    delta: req.body.delta,
    reason: req.body.reason || '',
  });
  res.json({ success: true, data, message: 'Supply stock adjusted' });
});

export const listLostFound = asyncHandler(async (req, res) => {
  const data = await hkService.listLostFound({ req, query: req.query });
  res.json({ success: true, data, message: 'Lost and found register retrieved' });
});

export const createLostFound = asyncHandler(async (req, res) => {
  const data = await hkService.createLostFound({
    req,
    body: req.body,
    files: req.files || [],
  });
  res.status(201).json({ success: true, data, message: 'Lost and found item logged' });
});

export const updateLostFoundStatus = asyncHandler(async (req, res) => {
  const data = await hkService.updateLostFoundStatus({
    req,
    itemId: req.params.itemId,
    body: req.body,
  });
  res.json({ success: true, data, message: 'Lost and found record updated' });
});

export const getMetrics = asyncHandler(async (req, res) => {
  const data = await hkService.getMetrics({ req, query: req.query });
  res.json({ success: true, data, message: 'Housekeeping metrics retrieved' });
});
