import mongoose from 'mongoose';
import {
  FOLIO_STATUSES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  integerMinorField,
} from './constants.js';

export const CHARGE_CATEGORIES = [
  'Room',
  'Tax',
  'ServiceCharge',
  'RoomService',
  'FoodBeverage',
  'Laundry',
  'Spa',
  'Minibar',
  'Transport',
  'Damage',
  'Fee',
  'Penalty',
  'Discount',
  'Adjustment',
  'Other',
];

const folioSplitAccountSchema = new mongoose.Schema(
  {
    splitId: { type: String, required: true, trim: true },
    payerName: { type: String, required: true, trim: true, maxlength: 140 },
    payerEmail: { type: String, lowercase: true, trim: true, default: '' },
    payerType: { type: String, enum: ['Guest', 'Company', 'Other'], default: 'Guest' },
    corporateAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CorporateRate',
      default: null,
    },
    companyCode: { type: String, uppercase: true, trim: true, default: '' },
    sharePercent: { type: Number, min: 0, max: 100, default: 0 },
    fixedAmountMinor: { ...integerMinorField(false, 0), default: 0 },
  },
  { _id: false }
);

const folioSchema = new mongoose.Schema(
  {
    folioNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    currency: { type: String, required: true, default: 'USD' },
    chargesTotalMinor: integerMinorField(true, 0),
    paymentsTotalMinor: integerMinorField(true, 0),
    balanceMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    preauthHeldMinor: { ...integerMinorField(false, 0), default: 0 },
    preauthCapturedMinor: { ...integerMinorField(false, 0), default: 0 },
    splitAccounts: { type: [folioSplitAccountSchema], default: [] },
    corporateAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CorporateRate',
      default: null,
    },
    companyCode: { type: String, uppercase: true, trim: true, default: '' },
    cityLedgerStatus: {
      type: String,
      enum: ['None', 'Open', 'PartiallyPaid', 'Settled'],
      default: 'None',
    },
    cityLedgerPostedAt: { type: Date, default: null },
    cityLedgerDueAt: { type: Date, default: null },
    flaggedUnpaid: { type: Boolean, default: false },
    status: { type: String, enum: FOLIO_STATUSES, default: 'Open' },
    settledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

folioSchema.index({ branch: 1, status: 1 });
folioSchema.index({ branch: 1, cityLedgerStatus: 1, cityLedgerDueAt: 1 });
folioSchema.index({ guest: 1, createdAt: -1 });

const taxLineBreakdownSchema = new mongoose.Schema(
  {
    code: { type: String, trim: true, uppercase: true, default: '' },
    name: { type: String, trim: true, default: '' },
    ratePercent: { type: Number, min: 0, max: 100, default: 0 },
    isInclusive: { type: Boolean, default: false },
    isCompound: { type: Boolean, default: false },
    amountMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
  },
  { _id: false }
);

const chargeAdjustmentHistorySchema = new mongoose.Schema(
  {
    deltaMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    previousTotalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    newTotalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    reason: { type: String, required: true, trim: true },
    adjustedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    adjustedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const chargeSchema = new mongoose.Schema(
  {
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    category: {
      type: String,
      enum: CHARGE_CATEGORIES,
      required: true,
    },
    description: { type: String, required: true, trim: true },
    serviceDate: { type: Date, default: Date.now },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    unitPriceMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    discountMinor: { ...integerMinorField(false, 0), default: 0 },
    serviceChargeMinor: { ...integerMinorField(false, 0), default: 0 },
    taxMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    inclusiveTaxMinor: { ...integerMinorField(false, 0), default: 0 },
    exclusiveTaxMinor: { ...integerMinorField(false, Number.MIN_SAFE_INTEGER), default: 0 },
    taxBreakdown: { type: [taxLineBreakdownSchema], default: [] },
    totalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    splitId: { type: String, trim: true, default: '' },
    payerName: { type: String, trim: true, default: '' },
    sourceType: { type: String, trim: true, default: '' },
    sourceRef: { type: String, trim: true, default: '' },
    transferredFromFolio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', default: null },
    transferredToFolio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', default: null },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    managerApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    voided: { type: Boolean, default: false },
    voidReason: { type: String, trim: true, default: '' },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    voidedAt: { type: Date, default: null },
    adjustmentHistory: { type: [chargeAdjustmentHistorySchema], default: [] },
  },
  { timestamps: true }
);

chargeSchema.index({ folio: 1, createdAt: 1 });
chargeSchema.index({ branch: 1, category: 1, createdAt: -1 });
chargeSchema.index({ branch: 1, serviceDate: 1 });
chargeSchema.index({ branch: 1, voided: 1, serviceDate: 1 });
chargeSchema.index(
  { sourceType: 1, sourceRef: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceType: { $gt: '' }, sourceRef: { $gt: '' } },
  }
);

const paymentSchema = new mongoose.Schema(
  {
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    amountMinor: {
      ...integerMinorField(true, Number.MIN_SAFE_INTEGER),
      validate: {
        validator: (v) => Number.isInteger(v) && v !== 0,
        message: 'Payment amountMinor must be a non-zero integer',
      },
    },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'Succeeded' },
    providerRef: { type: String, trim: true, default: '' },
    receiptNumber: { type: String, trim: true, uppercase: true, default: '' },
    referenceNumber: { type: String, trim: true, default: '' },
    bankTransferStatus: {
      type: String,
      enum: ['NotApplicable', 'PendingReceipt', 'Received'],
      default: 'NotApplicable',
    },
    markedReceivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    markedReceivedAt: { type: Date, default: null },
    last4: { type: String, trim: true, maxlength: 4, default: '' },
    paymentIntent: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentIntent', default: null },
    refundedMinor: { ...integerMinorField(false, 0), default: 0 },
    isRefund: { type: Boolean, default: false },
    refundOfPayment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    splitId: { type: String, trim: true, default: '' },
    corporateRate: { type: mongoose.Schema.Types.ObjectId, ref: 'CorporateRate', default: null },
    businessDate: { type: Date, default: null },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

paymentSchema.index({ folio: 1, createdAt: -1 });
paymentSchema.index({ branch: 1, status: 1, createdAt: -1 });
paymentSchema.index({ branch: 1, businessDate: 1, method: 1 });

const refundSchema = new mongoose.Schema(
  {
    refundNumber: { type: String, trim: true, uppercase: true, default: '' },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true },
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    amountMinor: integerMinorField(true, 1),
    reason: { type: String, required: true, trim: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestedAt: { type: Date, default: Date.now },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '' },
    refundPayment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    isAboveThreshold: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['Pending', 'Succeeded', 'Rejected', 'Failed'],
      default: 'Pending',
    },
    providerRef: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

refundSchema.index({ folio: 1, createdAt: -1 });
refundSchema.index({ branch: 1, status: 1, createdAt: -1 });
refundSchema.index({ payment: 1 });

const invoiceLineSchema = new mongoose.Schema(
  {
    serviceDate: { type: Date, default: Date.now },
    description: { type: String, required: true },
    category: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPriceMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    discountMinor: { ...integerMinorField(false, 0), default: 0 },
    serviceChargeMinor: { ...integerMinorField(false, 0), default: 0 },
    inclusiveTaxMinor: { ...integerMinorField(false, 0), default: 0 },
    exclusiveTaxMinor: { ...integerMinorField(false, Number.MIN_SAFE_INTEGER), default: 0 },
    taxMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    totalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
  },
  { _id: false }
);

const invoicePaymentLineSchema = new mongoose.Schema(
  {
    paidAt: { type: Date, default: Date.now },
    method: { type: String, default: '' },
    reference: { type: String, default: '' },
    amountMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['Final', 'Proforma'], default: 'Final' },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', default: null },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    currency: { type: String, required: true, uppercase: true, default: 'USD' },
    lineItems: { type: [invoiceLineSchema], default: [] },
    subtotalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    discountTotalMinor: { ...integerMinorField(false, 0), default: 0 },
    serviceChargeMinor: { ...integerMinorField(false, 0), default: 0 },
    taxBreakdown: { type: [taxLineBreakdownSchema], default: [] },
    taxTotalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    inclusiveTaxTotalMinor: { ...integerMinorField(false, 0), default: 0 },
    exclusiveTaxTotalMinor: { ...integerMinorField(false, Number.MIN_SAFE_INTEGER), default: 0 },
    totalMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    paidMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    balanceMinor: { ...integerMinorField(false, Number.MIN_SAFE_INTEGER), default: 0 },
    paymentsSnapshot: { type: [invoicePaymentLineSchema], default: [] },
    branchSnapshot: {
      name: { type: String, default: '' },
      code: { type: String, default: '' },
      addressText: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
    },
    guestSnapshot: {
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
      maskedId: { type: String, default: '' },
    },
    bookingSnapshot: {
      reference: { type: String, default: '' },
      checkIn: { type: Date, default: null },
      checkOut: { type: Date, default: null },
      nights: { type: Number, default: 1 },
      roomNumbers: { type: String, default: '' },
    },
    status: { type: String, enum: INVOICE_STATUSES, default: 'Finalised' },
    isImmutable: { type: Boolean, default: true },
    dueDate: { type: Date, default: null },
    issuedAt: { type: Date, default: Date.now },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    emailedAt: { type: Date, default: null },
    emailCount: { type: Number, default: 0, min: 0 },
    lastEmailedTo: { type: String, trim: true, lowercase: true, default: '' },
  },
  { timestamps: true }
);

invoiceSchema.index({ branch: 1, issuedAt: -1 });
invoiceSchema.index({ folio: 1 });
invoiceSchema.index({ booking: 1, type: 1 });

// Enforce strict immutability on finalised invoices (corrections require a CreditNote)
const IMMUTABLE_INVOICE_PATHS = [
  'invoiceNumber',
  'type',
  'branch',
  'folio',
  'booking',
  'guest',
  'currency',
  'lineItems',
  'subtotalMinor',
  'discountTotalMinor',
  'serviceChargeMinor',
  'taxBreakdown',
  'taxTotalMinor',
  'inclusiveTaxTotalMinor',
  'exclusiveTaxTotalMinor',
  'totalMinor',
  'paidMinor',
  'balanceMinor',
  'paymentsSnapshot',
  'status',
  'isImmutable',
];

invoiceSchema.pre('save', function enforceFinalisedImmutability() {
  if (!this.isNew && this.$locals?.wasFinalised) {
    for (const p of IMMUTABLE_INVOICE_PATHS) {
      if (this.isModified(p)) {
        const err = new Error(
          'Finalised invoices are immutable; issue a credit note for corrections'
        );
        err.statusCode = 409;
        throw err;
      }
    }
  }
});

invoiceSchema.post('init', function trackOriginalFinalised() {
  this.$locals = this.$locals || {};
  this.$locals.wasFinalised = this.status === 'Finalised' && this.isImmutable;
});

async function blockFinalisedInvoiceQueryMutation(next) {
  const existing = await this.model.findOne(this.getQuery()).select('status isImmutable').lean();
  if (existing && existing.status === 'Finalised' && existing.isImmutable !== false) {
    const update = this.getUpdate() || {};
    const setFields = update.$set || {};
    const touchedKeys = new Set([
      ...Object.keys(setFields),
      ...Object.keys(update).filter((k) => !k.startsWith('$')),
    ]);
    if (update.$inc) {
      for (const k of Object.keys(update.$inc)) touchedKeys.add(k);
    }
    const disallowed = [...touchedKeys].filter(
      (k) => !['emailedAt', 'emailCount', 'lastEmailedTo', 'updatedAt'].includes(k)
    );
    if (disallowed.length > 0) {
      const err = new Error(
        'Finalised invoices are immutable; issue a credit note for corrections'
      );
      err.statusCode = 409;
      return next(err);
    }
  }
  return next();
}

invoiceSchema.pre('updateOne', blockFinalisedInvoiceQueryMutation);
invoiceSchema.pre('findOneAndUpdate', blockFinalisedInvoiceQueryMutation);
invoiceSchema.pre('deleteOne', async function blockFinalisedDelete(next) {
  const existing = await this.model.findOne(this.getQuery()).select('status isImmutable').lean();
  if (existing && existing.status === 'Finalised' && existing.isImmutable !== false) {
    const err = new Error('Finalised invoices cannot be deleted; issue a credit note instead');
    err.statusCode = 409;
    return next(err);
  }
  return next();
});
invoiceSchema.pre('findOneAndDelete', async function blockFinalisedFindDelete(next) {
  const existing = await this.model.findOne(this.getQuery()).select('status isImmutable').lean();
  if (existing && existing.status === 'Finalised' && existing.isImmutable !== false) {
    const err = new Error('Finalised invoices cannot be deleted; issue a credit note instead');
    err.statusCode = 409;
    return next(err);
  }
  return next();
});

const creditNoteSchema = new mongoose.Schema(
  {
    creditNoteNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', required: true },
    currency: { type: String, uppercase: true, default: 'USD' },
    subtotalMinor: { ...integerMinorField(false, 0), default: 0 },
    taxTotalMinor: { ...integerMinorField(false, 0), default: 0 },
    amountMinor: integerMinorField(true, 1),
    creditNoteType: {
      type: String,
      enum: ['Correction', 'Allowance', 'RefundLinked'],
      default: 'Correction',
    },
    postToFolio: { type: Boolean, default: true },
    charge: { type: mongoose.Schema.Types.ObjectId, ref: 'Charge', default: null },
    refund: { type: mongoose.Schema.Types.ObjectId, ref: 'Refund', default: null },
    reason: { type: String, required: true, trim: true },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    issuedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

creditNoteSchema.index({ invoice: 1 });
creditNoteSchema.index({ branch: 1, issuedAt: -1 });

const paymentIntentRefundSchema = new mongoose.Schema(
  {
    refundRef: { type: String, required: true, uppercase: true, trim: true },
    amountMinor: integerMinorField(true, 1),
    reason: { type: String, trim: true, default: '' },
    refundedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    refundedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const paymentIntentSchema = new mongoose.Schema(
  {
    intentNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', default: null },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', default: null },
    amountMinor: integerMinorField(true, 1),
    currency: { type: String, required: true, uppercase: true, default: 'USD' },
    provider: { type: String, enum: ['simulated'], default: 'simulated' },
    purpose: { type: String, enum: ['booking', 'preauth', 'deposit', 'folio'], default: 'booking' },
    isPreauth: { type: Boolean, default: false },
    method: {
      type: String,
      enum: ['Card', 'PayAtHotel', 'Cash', 'BankTransfer', 'CorporateAccount'],
      default: 'Card',
    },
    status: {
      type: String,
      enum: [
        'RequiresPaymentMethod',
        'RequiresAction',
        'Succeeded',
        'Failed',
        'Cancelled',
        'Refunded',
        'PartiallyRefunded',
      ],
      default: 'RequiresPaymentMethod',
    },
    idempotencyKey: { type: String, trim: true, default: undefined },
    confirmIdempotencyKey: { type: String, trim: true, default: undefined },
    cardSummary: {
      brand: { type: String, trim: true, default: '' },
      last4: { type: String, trim: true, maxlength: 4, default: '' },
      expMonth: { type: Number, min: 1, max: 12, default: null },
      expYear: { type: Number, min: 2020, max: 2100, default: null },
      cardholderName: { type: String, trim: true, default: '' },
      billingEmail: { type: String, lowercase: true, trim: true, default: '' },
    },
    authCode: { type: String, trim: true, default: '' },
    threeDSRequired: { type: Boolean, default: false },
    failureCode: { type: String, trim: true, default: '' },
    failureMessage: { type: String, trim: true, default: '' },
    refundedMinor: { ...integerMinorField(false, 0), default: 0 },
    refunds: { type: [paymentIntentRefundSchema], default: [] },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

paymentIntentSchema.index({ branch: 1, booking: 1, createdAt: -1 });
paymentIntentSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
paymentIntentSchema.index({ confirmIdempotencyKey: 1 }, { sparse: true });

const nightAuditSchema = new mongoose.Schema(
  {
    auditNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    businessDate: { type: Date, required: true },
    status: { type: String, enum: ['Completed', 'Reopened'], default: 'Completed' },
    isClosed: { type: Boolean, default: true },
    closedAt: { type: Date, default: Date.now },
    runBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    isManual: { type: Boolean, default: true },
    steps: {
      roomCharges: {
        processedBookings: { type: Number, default: 0 },
        postedCount: { type: Number, default: 0 },
        skippedAlreadyPosted: { type: Number, default: 0 },
        totalPostedMinor: integerMinorField(false, 0),
        bookingRefs: [{ type: String }],
      },
      noShows: {
        markedCount: { type: Number, default: 0 },
        bookingIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }],
      },
      unpaidFolios: {
        flaggedCount: { type: Number, default: 0 },
        totalBalanceMinor: integerMinorField(false, 0),
        folioIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Folio' }],
      },
      dayClosed: { type: Boolean, default: true },
    },
    summary: {
      roomRevenueMinor: integerMinorField(false, 0),
      ancillaryRevenueMinor: integerMinorField(false, 0),
      taxMinor: integerMinorField(false, 0),
      serviceChargeMinor: integerMinorField(false, 0),
      discountsMinor: integerMinorField(false, 0),
      paymentsCollectedMinor: integerMinorField(false, 0),
      refundsMinor: integerMinorField(false, 0),
      netRevenueMinor: integerMinorField(false, Number.MIN_SAFE_INTEGER),
      unpaidBalanceTotalMinor: integerMinorField(false, 0),
      occupiedRooms: { type: Number, default: 0 },
      totalRooms: { type: Number, default: 0 },
    },
    reopenHistory: [
      {
        reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        reason: { type: String, trim: true, default: '' },
        reopenedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

nightAuditSchema.index({ branch: 1, businessDate: 1 }, { unique: true });
nightAuditSchema.index({ branch: 1, createdAt: -1 });

export const Folio = mongoose.models.Folio || mongoose.model('Folio', folioSchema);
export const Charge = mongoose.models.Charge || mongoose.model('Charge', chargeSchema);
export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
export const Refund = mongoose.models.Refund || mongoose.model('Refund', refundSchema);
export const Invoice = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);
export const CreditNote =
  mongoose.models.CreditNote || mongoose.model('CreditNote', creditNoteSchema);
export const PaymentIntent =
  mongoose.models.PaymentIntent || mongoose.model('PaymentIntent', paymentIntentSchema);
export const NightAudit =
  mongoose.models.NightAudit || mongoose.model('NightAudit', nightAuditSchema);
