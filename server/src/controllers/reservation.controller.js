import * as reservationService from '../services/reservation.service.js';
import * as staffReservationService from '../services/staffReservation.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendPaginated, sendSuccess } from '../utils/response.js';

export const listPublicBranches = asyncHandler(async (_req, res) => {
  const data = await reservationService.listPublicBranches();
  return sendSuccess(res, { data });
});

export const getPublicBranchDetail = asyncHandler(async (req, res) => {
  const data = await reservationService.getPublicBranchDetail(req.params.idOrSlug);
  return sendSuccess(res, { data });
});

export const listPublicRoomTypes = asyncHandler(async (req, res) => {
  const data = await reservationService.listPublicRoomTypes(req.query);
  return sendSuccess(res, { data });
});

export const listPublicRatePlans = asyncHandler(async (req, res) => {
  const data = await reservationService.listPublicRatePlans(req.query);
  return sendSuccess(res, { data });
});

export const create = asyncHandler(async (req, res) => {
  const data = await reservationService.createBooking(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Reservation created',
  });
});

export const list = asyncHandler(async (req, res) => {
  const result = await reservationService.listBookings(req, req.query);
  return sendPaginated(res, result);
});

export const getById = asyncHandler(async (req, res) => {
  const data = await reservationService.getBookingById(req, req.params.id);
  return sendSuccess(res, { data });
});

export const modify = asyncHandler(async (req, res) => {
  const data = await reservationService.modifyBooking(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation updated' });
});

export const updateSpecialRequests = asyncHandler(async (req, res) => {
  const data = await reservationService.updateSpecialRequests(
    req,
    req.params.id,
    req.body.specialRequests
  );
  return sendSuccess(res, { data, message: 'Special requests updated' });
});

export const cancel = asyncHandler(async (req, res) => {
  const data = await reservationService.cancelBooking(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation cancelled' });
});

export const confirm = asyncHandler(async (req, res) => {
  const booking = await reservationService.confirmBookingFromPayment({
    bookingId: req.params.id,
    method: req.body.method || 'PayAtHotel',
    guaranteeType: 'PayAtHotel',
    paidMinor: 0,
    actorUserId: req.user.id,
    req,
  });
  return sendSuccess(res, { data: { booking }, message: 'Reservation confirmed' });
});

export const assignRoom = asyncHandler(async (req, res) => {
  const data = await reservationService.assignRoomToBooking(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Room assignment updated' });
});

export const transitionStatus = asyncHandler(async (req, res) => {
  const data = await reservationService.transitionBookingStatus(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation status updated' });
});

export const getCalendar = asyncHandler(async (req, res) => {
  const data = await staffReservationService.getReservationCalendar(req, req.query);
  return sendSuccess(res, { data });
});

export const getDayLists = asyncHandler(async (req, res) => {
  const data = await staffReservationService.getDayLists(req, req.query);
  return sendSuccess(res, { data });
});

export const validateMove = asyncHandler(async (req, res) => {
  const data = await staffReservationService.validateMoveBooking(req, req.params.id, req.body);
  return sendSuccess(res, { data });
});

export const move = asyncHandler(async (req, res) => {
  const data = await staffReservationService.moveBooking(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation updated on calendar' });
});

export const getCancellationPreview = asyncHandler(async (req, res) => {
  const data = await staffReservationService.previewBookingCancellation(req, req.params.id);
  return sendSuccess(res, { data });
});

export const addNote = asyncHandler(async (req, res) => {
  const data = await staffReservationService.addBookingNote(req, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Staff note added' });
});

export const resendConfirmation = asyncHandler(async (req, res) => {
  const data = await staffReservationService.resendBookingConfirmation(req, req.params.id);
  return sendSuccess(res, { data, message: 'Confirmation email re-sent' });
});

export const convertToGroup = asyncHandler(async (req, res) => {
  const data = await staffReservationService.convertBookingToGroup(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation converted to group booking' });
});
