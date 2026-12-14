import { Booking, Branch, Folio, Payment, PaymentIntent } from '../../models/index.js';
import { getPaymentProvider } from './paymentProvider.js';
import { confirmBookingFromPayment, getBookingPopulated } from '../reservation.service.js';
import { nextSequence } from '../sequence.service.js';
import { ensureBranchAccess } from '../roomType.service.js';
import { toBranchCalendarDay } from '../../utils/dates.js';
import { audit } from '../../utils/audit.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';

function assertIntentAccess(req, intent) {
  if (!req?.user) return;
  if (req.user.roleName === 'Guest') {
    const guestId = req.user.guestProfile ? String(req.user.guestProfile) : '';
    if (!guestId || String(intent.guest || '') !== guestId) {
      throw new ForbiddenError('Guests can only access their own payment intents');
    }
    return;
  }
  ensureBranchAccess(req, intent.branch);
}

export async function createPaymentIntent(
  req,
  { bookingId, mode = 'deposit', method = 'Card', idempotencyKey },
  { allowPublicAccess = false } = {}
) {
  const booking = await Booking.findById(bookingId).lean();
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');

  if (!allowPublicAccess) {
    if (req.user.roleName === 'Guest') {
      const guestId = req.user.guestProfile ? String(req.user.guestProfile) : '';
      if (!guestId || String(booking.guest) !== guestId) {
        throw new ForbiddenError('Guests can only initiate payment for their own reservations');
      }
    } else {
      ensureBranchAccess(req, booking.branch);
    }
  }

  if (!['Pending', 'Confirmed'].includes(booking.status)) {
    throw new ConflictError(`Cannot create payment intent for a ${booking.status} reservation`);
  }

  if (
    booking.status === 'Pending' &&
    booking.holdExpiresAt &&
    new Date(booking.holdExpiresAt).getTime() <= Date.now()
  ) {
    throw new ConflictError('Reservation hold has expired; please start a new reservation');
  }

  const effectiveKey = idempotencyKey || req.headers['idempotency-key'] || undefined;
  if (effectiveKey) {
    const existing = await PaymentIntent.findOne({ idempotencyKey: String(effectiveKey) }).lean();
    if (existing) {
      return { intent: existing, idempotentReplay: true };
    }
  }

  const depositTarget = booking.priceSnapshot?.depositRequiredMinor || 0;
  const grandTotal = booking.priceSnapshot?.grandTotalMinor || 0;
  const targetTotal = mode === 'deposit' && depositTarget > 0 ? depositTarget : grandTotal;
  const remainingMinor = Math.max(0, targetTotal - (booking.paidAmountMinor || 0));

  if (remainingMinor < 1) {
    throw new BadRequestError('No balance due for this reservation');
  }

  const provider = getPaymentProvider();
  await provider.createIntent({
    amountMinor: remainingMinor,
    currency: booking.priceSnapshot?.currency || 'USD',
  });

  const yr = String(new Date().getUTCFullYear()).slice(-2);
  const intentNumber = await nextSequence('PI', { padLength: 6, year: yr });

  const intent = await PaymentIntent.create({
    intentNumber,
    branch: booking.branch,
    booking: booking._id,
    guest: booking.guest,
    amountMinor: remainingMinor,
    currency: booking.priceSnapshot?.currency || 'USD',
    provider: provider.name,
    method,
    status: 'RequiresPaymentMethod',
    ...(effectiveKey ? { idempotencyKey: String(effectiveKey) } : {}),
    createdBy: req?.user?.id || null,
  });

  await audit(
    req,
    'payment_intent.create',
    'PaymentIntent',
    null,
    {
      intentNumber: intent.intentNumber,
      booking: String(booking._id),
      amountMinor: intent.amountMinor,
      method: intent.method,
    },
    String(intent._id)
  );

  return { intent: intent.toObject(), idempotentReplay: false };
}

export async function getPaymentIntentById(req, intentId, { allowPublicAccess = false } = {}) {
  const intent = await PaymentIntent.findById(intentId).lean();
  if (!intent) throw new NotFoundError('Payment intent not found');
  if (!allowPublicAccess) assertIntentAccess(req, intent);
  return { intent };
}

export async function confirmPaymentIntent(
  req,
  intentId,
  payload,
  { allowPublicAccess = false } = {}
) {
  const intent = await PaymentIntent.findById(intentId);
  if (!intent) throw new NotFoundError('Payment intent not found');
  if (!allowPublicAccess) assertIntentAccess(req, intent);

  const confirmKey = payload.idempotencyKey || req.headers['idempotency-key'] || undefined;

  if (intent.status === 'Succeeded') {
    const booking = intent.booking ? await getBookingPopulated(intent.booking) : null;
    return {
      intent: intent.toObject(),
      booking,
      requiresAction: false,
      idempotentReplay: true,
    };
  }

  if (confirmKey) {
    const alreadyConfirmed = await PaymentIntent.findOne({
      _id: { $ne: intent._id },
      confirmIdempotencyKey: String(confirmKey),
      status: 'Succeeded',
    }).lean();
    if (alreadyConfirmed) {
      const booking = alreadyConfirmed.booking
        ? await getBookingPopulated(alreadyConfirmed.booking)
        : null;
      return {
        intent: alreadyConfirmed,
        booking,
        requiresAction: false,
        idempotentReplay: true,
      };
    }
  }

  if (['Cancelled', 'Refunded', 'PartiallyRefunded'].includes(intent.status)) {
    throw new ConflictError(`Cannot confirm a ${intent.status} payment intent`);
  }

  const method = payload.method || 'Card';

  if (method === 'PayAtHotel') {
    intent.method = 'PayAtHotel';
    intent.status = 'Succeeded';
    intent.confirmedAt = new Date();
    intent.failureCode = '';
    intent.failureMessage = '';
    if (confirmKey) intent.confirmIdempotencyKey = String(confirmKey);
    await intent.save();

    let booking = null;
    if (intent.booking) {
      booking = await confirmBookingFromPayment({
        bookingId: intent.booking,
        method: 'PayAtHotel',
        guaranteeType: 'PayAtHotel',
        paidMinor: 0,
        paymentIntentId: intent._id,
        actorUserId: req?.user?.id || null,
        req,
      });
    }

    await audit(
      req,
      'payment_intent.confirm',
      'PaymentIntent',
      null,
      { intentNumber: intent.intentNumber, method: 'PayAtHotel', status: 'Succeeded' },
      String(intent._id)
    );

    return { intent: intent.toObject(), booking, requiresAction: false, idempotentReplay: false };
  }

  const provider = getPaymentProvider(intent.provider);
  const outcome = await provider.confirmIntent({
    cardholderName: payload.cardholderName,
    cardNumber: payload.cardNumber,
    expMonth: payload.expMonth,
    expYear: payload.expYear,
    cvc: payload.cvc,
    billingEmail: payload.billingEmail,
    threeDSCode: payload.threeDSCode,
  });

  intent.method = 'Card';
  intent.cardSummary = outcome.cardSummary;
  intent.threeDSRequired = Boolean(outcome.threeDSRequired);
  intent.authCode = outcome.authCode || '';
  intent.failureCode = outcome.failureCode || '';
  intent.failureMessage = outcome.failureMessage || '';

  if (outcome.outcome === 'requires_action') {
    intent.status = 'RequiresAction';
    await intent.save();
    return {
      intent: intent.toObject(),
      booking: null,
      requiresAction: true,
      idempotentReplay: false,
    };
  }

  if (outcome.outcome === 'failed') {
    intent.status = 'Failed';
    await intent.save();
    await audit(
      req,
      'payment_intent.failed',
      'PaymentIntent',
      null,
      {
        intentNumber: intent.intentNumber,
        failureCode: intent.failureCode,
        last4: intent.cardSummary?.last4,
      },
      String(intent._id)
    );
    return {
      intent: intent.toObject(),
      booking: null,
      requiresAction: false,
      idempotentReplay: false,
    };
  }

  intent.status = 'Succeeded';
  intent.confirmedAt = new Date();
  if (confirmKey) intent.confirmIdempotencyKey = String(confirmKey);
  await intent.save();

  let booking = null;
  if (intent.purpose === 'folio' && intent.folio) {
    const folioDoc = await Folio.findById(intent.folio);
    if (folioDoc) {
      // Idempotent guard: never record a second folio Payment row for the same PaymentIntent
      const existingFolioPay = await Payment.findOne({ paymentIntent: intent._id })
        .select('_id')
        .lean();
      if (!existingFolioPay) {
        const branchDoc = await Branch.findById(folioDoc.branch).select('timezone').lean();
        const yr = String(new Date().getUTCFullYear()).slice(-2);
        const receiptNumber = await nextSequence('RCP', { padLength: 6, year: yr });
        const businessDate = toBranchCalendarDay(new Date(), branchDoc?.timezone || 'UTC');

        await Payment.create({
          folio: folioDoc._id,
          branch: folioDoc.branch,
          amountMinor: intent.amountMinor,
          method: 'Card',
          status: 'Succeeded',
          providerRef: intent.intentNumber,
          receiptNumber,
          paymentIntent: intent._id,
          businessDate,
          last4: intent.cardSummary?.last4 || '',
          receivedBy: req?.user?.id || null,
          notes:
            `Card settlement (${intent.cardSummary?.brand || 'Card'} ${intent.authCode || ''})`.trim(),
        });

        const succeededPayments = await Payment.find({
          folio: folioDoc._id,
          status: { $in: ['Succeeded', 'Partially Refunded'] },
        })
          .select('amountMinor')
          .lean();
        folioDoc.paymentsTotalMinor = succeededPayments.reduce(
          (s, p) => s + (p.amountMinor || 0),
          0
        );
        folioDoc.balanceMinor = (folioDoc.chargesTotalMinor || 0) - folioDoc.paymentsTotalMinor;
        if (folioDoc.balanceMinor <= 0 && folioDoc.status === 'Open') {
          folioDoc.status = 'Settled';
          folioDoc.settledAt = new Date();
        }
        await folioDoc.save();

        if (intent.booking) {
          await Booking.updateOne(
            { _id: intent.booking },
            { $inc: { paidAmountMinor: intent.amountMinor } }
          );
        }
      }
    }
    if (intent.booking) {
      booking = await getBookingPopulated(intent.booking);
    }
  } else if (intent.purpose === 'preauth') {
    if (intent.booking) {
      const existingBooking = await Booking.findById(intent.booking).select('guaranteeType').lean();
      if (
        existingBooking &&
        !['FullPrepaid', 'DepositPaid'].includes(existingBooking.guaranteeType)
      ) {
        await Booking.updateOne(
          { _id: intent.booking },
          {
            $set: {
              guaranteeType: 'CardPreauth',
              paymentIntentId: intent._id,
            },
          }
        );
      }
      booking = await getBookingPopulated(intent.booking);
    }
  } else if (intent.booking) {
    const existingBooking = await Booking.findById(intent.booking).select('priceSnapshot').lean();
    const isFull =
      existingBooking &&
      intent.amountMinor >= (existingBooking.priceSnapshot?.grandTotalMinor || 0);
    booking = await confirmBookingFromPayment({
      bookingId: intent.booking,
      method: 'Card',
      guaranteeType: isFull ? 'FullPrepaid' : 'DepositPaid',
      paidMinor: intent.amountMinor,
      paymentIntentId: intent._id,
      actorUserId: req?.user?.id || null,
      req,
    });
  }

  await audit(
    req,
    'payment_intent.confirm',
    'PaymentIntent',
    null,
    {
      intentNumber: intent.intentNumber,
      status: 'Succeeded',
      authCode: intent.authCode,
      last4: intent.cardSummary?.last4,
      brand: intent.cardSummary?.brand,
    },
    String(intent._id)
  );

  return { intent: intent.toObject(), booking, requiresAction: false, idempotentReplay: false };
}

export async function cancelPaymentIntent(req, intentId) {
  const intent = await PaymentIntent.findById(intentId);
  if (!intent) throw new NotFoundError('Payment intent not found');
  assertIntentAccess(req, intent);

  if (!['RequiresPaymentMethod', 'RequiresAction', 'Failed'].includes(intent.status)) {
    throw new ConflictError(`Cannot cancel a payment intent in ${intent.status} status`);
  }

  const provider = getPaymentProvider(intent.provider);
  await provider.cancelIntent({ intentNumber: intent.intentNumber });

  intent.status = 'Cancelled';
  intent.cancelledAt = new Date();
  await intent.save();
  await audit(
    req,
    'payment_intent.cancel',
    'PaymentIntent',
    null,
    { intentNumber: intent.intentNumber, status: 'Cancelled' },
    String(intent._id)
  );
  return { intent: intent.toObject() };
}

export async function refundPaymentIntent(req, intentId, { amountMinor, reason }) {
  const intent = await PaymentIntent.findById(intentId);
  if (!intent) throw new NotFoundError('Payment intent not found');
  ensureBranchAccess(req, intent.branch);

  if (!['Succeeded', 'PartiallyRefunded'].includes(intent.status)) {
    throw new ConflictError(`Cannot refund a payment intent in ${intent.status} status`);
  }
  if (intent.method === 'PayAtHotel') {
    throw new BadRequestError('Pay-at-hotel guarantees have no captured funds to refund');
  }

  const availableToRefund = intent.amountMinor - (intent.refundedMinor || 0);
  const refundAmount = amountMinor ?? availableToRefund;
  if (refundAmount < 1 || refundAmount > availableToRefund) {
    throw new BadRequestError(
      `Refund amount must be between 1 and ${availableToRefund} minor units`
    );
  }

  const provider = getPaymentProvider(intent.provider);
  const res = await provider.refundIntent({ amountMinor: refundAmount });

  intent.refundedMinor = (intent.refundedMinor || 0) + refundAmount;
  intent.status = intent.refundedMinor >= intent.amountMinor ? 'Refunded' : 'PartiallyRefunded';
  intent.refunds.push({
    refundRef: res.refundRef,
    amountMinor: refundAmount,
    reason,
    refundedBy: req.user.id,
    refundedAt: new Date(),
  });
  await intent.save();

  await audit(
    req,
    'payment_intent.refund',
    'PaymentIntent',
    null,
    {
      intentNumber: intent.intentNumber,
      refundRef: res.refundRef,
      amountMinor: refundAmount,
      status: intent.status,
      reason,
    },
    String(intent._id)
  );

  return { intent: intent.toObject() };
}
