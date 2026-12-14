import * as maintenanceService from '../services/maintenance.service.js';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const listTickets = asyncHandler(async (req, res) => {
  const data = await maintenanceService.listTickets({ req, query: req.query });
  res.json({ success: true, data, message: 'Maintenance tickets retrieved' });
});

export const createTicket = asyncHandler(async (req, res) => {
  const data = await maintenanceService.createTicket({
    req,
    body: req.body,
    files: req.files || [],
  });
  res.status(201).json({ success: true, data, message: 'Maintenance ticket created' });
});

export const getTicket = asyncHandler(async (req, res) => {
  const data = await maintenanceService.getTicketById({ req, ticketId: req.params.ticketId });
  res.json({ success: true, data, message: 'Maintenance ticket retrieved' });
});

export const suggestTechnicians = asyncHandler(async (req, res) => {
  const items = await maintenanceService.suggestTechnicians({
    req,
    branchId: req.query.branchId,
    category: req.query.category || 'General',
  });
  res.json({ success: true, data: { items }, message: 'Technician suggestions retrieved' });
});

export const assignTicket = asyncHandler(async (req, res) => {
  const data = await maintenanceService.assignTicket({
    req,
    ticketId: req.params.ticketId,
    assignedTo: req.body.assignedTo ?? null,
    autoAssign: Boolean(req.body.autoAssign),
  });
  res.json({ success: true, data, message: 'Ticket assignment updated' });
});

export const transitionStatus = asyncHandler(async (req, res) => {
  const data = await maintenanceService.transitionTicketStatus({
    req,
    ticketId: req.params.ticketId,
    toStatus: req.body.toStatus,
    reason: req.body.reason || '',
  });
  res.json({ success: true, data, message: `Ticket moved to ${req.body.toStatus}` });
});

export const applyRoomImpact = asyncHandler(async (req, res) => {
  const data = await maintenanceService.applyRoomImpactEndpoint({
    req,
    ticketId: req.params.ticketId,
    roomImpact: req.body.roomImpact,
    expectedReturnDate: req.body.expectedReturnDate || null,
  });
  res.json({ success: true, data, message: 'Room impact updated' });
});

export const addComment = asyncHandler(async (req, res) => {
  const data = await maintenanceService.addComment({
    req,
    ticketId: req.params.ticketId,
    body: req.body.body,
  });
  res.status(201).json({ success: true, data, message: 'Comment added' });
});

export const addWorkLog = asyncHandler(async (req, res) => {
  const data = await maintenanceService.addWorkLog({
    req,
    ticketId: req.params.ticketId,
    summary: req.body.summary,
    minutesSpent: req.body.minutesSpent,
    partsUsed: req.body.partsUsed || [],
    costMinor: req.body.costMinor || 0,
  });
  res.status(201).json({ success: true, data, message: 'Work log recorded' });
});

export const uploadPhotos = asyncHandler(async (req, res) => {
  const data = await maintenanceService.uploadTicketPhotos({
    req,
    ticketId: req.params.ticketId,
    files: req.files || [],
  });
  res.status(201).json({ success: true, data, message: 'Ticket photos uploaded' });
});

export const runSlaScan = asyncHandler(async (req, res) => {
  const data = await maintenanceService.runSlaEscalationScan({
    req,
    branchId: req.body?.branchId,
    now: req.body?.nowIso ? new Date(req.body.nowIso) : new Date(),
  });
  res.json({ success: true, data, message: 'SLA scan completed' });
});

export const listSchedules = asyncHandler(async (req, res) => {
  const items = await maintenanceService.listPreventiveSchedules({ req, query: req.query });
  res.json({ success: true, data: { items }, message: 'Preventive schedules retrieved' });
});

export const createSchedule = asyncHandler(async (req, res) => {
  const data = await maintenanceService.createPreventiveSchedule({ req, body: req.body });
  res.status(201).json({ success: true, data, message: 'Preventive schedule created' });
});

export const runDueSchedules = asyncHandler(async (req, res) => {
  const data = await maintenanceService.runDuePreventiveSchedules({
    req,
    branchId: req.body?.branchId,
    now: req.body?.nowIso ? new Date(req.body.nowIso) : new Date(),
  });
  res.json({ success: true, data, message: 'Preventive maintenance schedules processed' });
});

export const getReports = asyncHandler(async (req, res) => {
  const data = await maintenanceService.getMaintenanceReports({ req, query: req.query });
  res.json({ success: true, data, message: 'Maintenance reports retrieved' });
});
