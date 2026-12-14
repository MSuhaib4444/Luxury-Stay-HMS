import * as frontDeskService from '../services/frontDesk.service.js';
import { getBookingPopulated } from '../services/reservation.service.js';
import { buildRegistrationCardPdf } from '../services/registrationCard.service.js';
import { ensureBranchAccess } from '../services/roomType.service.js';
import { Branch } from '../models/index.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function getDashboard(req, res, next) {
  try {
    const data = await frontDeskService.getFrontDeskDashboard(req, req.query);
    return sendSuccess(res, { data });
  } catch (err) {
    return next(err);
  }
}

export async function uploadIdDocument(req, res, next) {
  try {
    if (!req.file) {
      throw new BadRequestError('ID document file is required');
    }
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Identity document uploaded',
      data: {
        documentUrl: `/uploads/${req.file.filename}`,
        documentOriginalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getCheckInPreview(req, res, next) {
  try {
    const data = await frontDeskService.getCheckInPreview(req, req.params.id);
    return sendSuccess(res, { data });
  } catch (err) {
    return next(err);
  }
}

export async function checkIn(req, res, next) {
  try {
    const data = await frontDeskService.executeCheckIn(req, req.params.id, req.body);
    console.log('[front-desk] check-in complete:', { bookingId: req.params.id, staff: req.user?.email });
    return sendSuccess(res, { message: 'Guest checked in', data });
  } catch (err) {
    return next(err);
  }
}

export async function createWalkInPaymentIntent(req, res, next) {
  try {
    const data = await frontDeskService.createWalkInPaymentIntent(req, req.body);
    return sendSuccess(res, {
      statusCode: data.idempotentReplay ? 200 : 201,
      message: 'Walk-in card authorisation prepared',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function walkInCheckIn(req, res, next) {
  try {
    const data = await frontDeskService.executeWalkInCheckIn(req, req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Walk-in guest checked in', data });
  } catch (err) {
    return next(err);
  }
}

export async function createBookingPaymentIntent(req, res, next) {
  try {
    const data = await frontDeskService.createFrontDeskBookingPaymentIntent(
      req,
      req.params.id,
      req.body
    );
    return sendSuccess(res, {
      statusCode: data.idempotentReplay ? 200 : 201,
      message: 'Front-desk payment intent created',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getRegistrationCardPdf(req, res, next) {
  try {
    const booking = await getBookingPopulated(req.params.id);
    if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
    ensureBranchAccess(req, booking.branch?._id || booking.branch);
    const branch = await Branch.findById(booking.branch?._id || booking.branch).lean();

    const buffer = await buildRegistrationCardPdf({ booking, branch });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="registration-${booking.reference}.pdf"`
    );
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
}

export async function getFolio(req, res, next) {
  try {
    const data = await frontDeskService.getBookingFolioDetails(req, req.params.id);
    return sendSuccess(res, { data });
  } catch (err) {
    return next(err);
  }
}

export async function postCharge(req, res, next) {
  try {
    const data = await frontDeskService.postFolioCharge(req, req.params.id, req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Charge posted to folio', data });
  } catch (err) {
    return next(err);
  }
}

export async function recordPayment(req, res, next) {
  try {
    const data = await frontDeskService.recordFolioPayment(req, req.params.id, req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Payment recorded on folio', data });
  } catch (err) {
    return next(err);
  }
}

export async function checkOut(req, res, next) {
  try {
    const data = await frontDeskService.executeCheckOut(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Guest checked out', data });
  } catch (err) {
    return next(err);
  }
}

export async function requestLateCheckout(req, res, next) {
  try {
    const data = await frontDeskService.requestLateCheckout(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Late check-out requested', data });
  } catch (err) {
    return next(err);
  }
}

export async function decideLateCheckout(req, res, next) {
  try {
    const data = await frontDeskService.decideLateCheckout(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Late check-out request updated', data });
  } catch (err) {
    return next(err);
  }
}

export async function roomChange(req, res, next) {
  try {
    const data = await frontDeskService.changeRoomDuringStay(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Room transferred successfully', data });
  } catch (err) {
    return next(err);
  }
}

export async function extendStay(req, res, next) {
  try {
    const data = await frontDeskService.extendStayDuringStay(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Stay extended and folio updated', data });
  } catch (err) {
    return next(err);
  }
}

export async function earlyDeparture(req, res, next) {
  try {
    const data = await frontDeskService.processEarlyDeparture(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Early departure recalculated', data });
  } catch (err) {
    return next(err);
  }
}

export async function listHandovers(req, res, next) {
  try {
    const data = await frontDeskService.listShiftHandovers(req, req.query);
    return sendSuccess(res, { data });
  } catch (err) {
    return next(err);
  }
}

export async function createHandover(req, res, next) {
  try {
    const data = await frontDeskService.createShiftHandover(req, req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Shift handover logged', data });
  } catch (err) {
    return next(err);
  }
}

export async function acknowledgeHandover(req, res, next) {
  try {
    const data = await frontDeskService.acknowledgeShiftHandover(req, req.params.id, req.body);
    return sendSuccess(res, { message: 'Shift handover acknowledged', data });
  } catch (err) {
    return next(err);
  }
}
