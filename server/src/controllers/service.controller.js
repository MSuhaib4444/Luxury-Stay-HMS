import * as guestServices from '../services/guestServices.service.js';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const listCatalog = asyncHandler(async (req, res) => {
  const items = await guestServices.listCatalogItems({
    req,
    query: req.query,
    publicOnly: !req.user || req.user.roleName === 'Guest',
  });
  res.json({ success: true, data: { items }, message: 'Service catalogue retrieved' });
});

export const createCatalogItem = asyncHandler(async (req, res) => {
  const data = await guestServices.createCatalogItem({
    req,
    body: req.body,
    file: req.file || null,
  });
  res.status(201).json({ success: true, data, message: 'Service item added to catalogue' });
});

export const updateCatalogItem = asyncHandler(async (req, res) => {
  const data = await guestServices.updateCatalogItem({
    req,
    itemId: req.params.itemId,
    body: req.body,
    file: req.file || null,
  });
  res.json({ success: true, data, message: 'Service catalogue item updated' });
});

export const reorderCatalog = asyncHandler(async (req, res) => {
  const items = await guestServices.reorderCatalogItems({
    req,
    branchId: req.body.branchId,
    orderedIds: req.body.orderedIds,
  });
  res.json({ success: true, data: { items }, message: 'Catalogue order updated' });
});

export const listRequests = asyncHandler(async (req, res) => {
  const data = await guestServices.listServiceRequests({ req, query: req.query });
  res.json({ success: true, data, message: 'Service requests retrieved' });
});

export const createRequest = asyncHandler(async (req, res) => {
  const data = await guestServices.createServiceRequest({ req, body: req.body });
  res.status(201).json({ success: true, data, message: 'Guest service request submitted' });
});

export const transitionRequest = asyncHandler(async (req, res) => {
  const data = await guestServices.transitionServiceRequest({
    req,
    requestId: req.params.requestId,
    toStatus: req.body.toStatus,
    reason: req.body.reason || '',
  });
  res.json({ success: true, data, message: `Request marked ${req.body.toStatus}` });
});

export const updateTransport = asyncHandler(async (req, res) => {
  const data = await guestServices.updateTransportDispatch({
    req,
    requestId: req.params.requestId,
    body: req.body,
  });
  res.json({ success: true, data, message: 'Transport dispatch updated' });
});

export const rateRequest = asyncHandler(async (req, res) => {
  const data = await guestServices.rateServiceRequest({
    req,
    requestId: req.params.requestId,
    rating: req.body.rating,
    comment: req.body.comment || '',
  });
  res.json({ success: true, data, message: 'Thank you for rating this service' });
});

export const listWakeUpCalls = asyncHandler(async (req, res) => {
  const items = await guestServices.listWakeUpCalls({ req, query: req.query });
  res.json({ success: true, data: { items }, message: 'Wake-up calls retrieved' });
});

export const scheduleWakeUpCall = asyncHandler(async (req, res) => {
  const data = await guestServices.scheduleWakeUpCall({ req, body: req.body });
  res.status(201).json({ success: true, data, message: 'Wake-up call scheduled' });
});

export const updateWakeUpStatus = asyncHandler(async (req, res) => {
  const data = await guestServices.updateWakeUpCallStatus({
    req,
    wakeUpId: req.params.wakeUpId,
    status: req.body.status,
    notes: req.body.notes || '',
  });
  res.json({ success: true, data, message: 'Wake-up call updated' });
});

export const processDueWakeUpCalls = asyncHandler(async (req, res) => {
  const data = await guestServices.processDueWakeUpCalls({
    req,
    branchId: req.body?.branchId,
    now: req.body?.nowIso ? new Date(req.body.nowIso) : new Date(),
  });
  res.json({ success: true, data, message: 'Due wake-up calls checked' });
});

export const generateOccasionRequests = asyncHandler(async (req, res) => {
  const data = await guestServices.generatePreArrivalOccasionRequests({
    req,
    branchId: req.body?.branchId,
    now: req.body?.nowIso ? new Date(req.body.nowIso) : new Date(),
  });
  res.json({ success: true, data, message: 'Pre-arrival occasion amenities checked' });
});
