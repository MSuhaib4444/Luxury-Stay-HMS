import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');
const isoDateString = z.string().trim().min(8).max(32);

export const bookingIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const handoverIdParamSchema = {
  params: z.object({ id: objectId }),
};

export const dashboardQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
};

const idDocumentInputSchema = z.object({
  type: z.enum(['Passport', 'NationalID', 'DriversLicense', 'Other']),
  number: z.string().trim().min(3, 'ID number is required').max(40),
  country: z.string().trim().max(80).optional().default(''),
  expiryDate: z.string().trim().optional().nullable(),
  documentUrl: z.string().trim().max(500).optional().default(''),
  documentOriginalName: z.string().trim().max(200).optional().default(''),
});

const additionalGuestSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  idType: z.string().trim().max(40).optional().default(''),
  idNumber: z.string().trim().max(40).optional().default(''),
  relationship: z.string().trim().max(60).optional().default(''),
});

const roomAssignmentInputSchema = z.object({
  lineId: objectId.optional(),
  roomIds: z.array(objectId).min(1).max(20),
});

export const checkInSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    roomAssignments: z.array(roomAssignmentInputSchema).optional(),
    idDocument: idDocumentInputSchema,
    additionalGuests: z.array(additionalGuestSchema).max(15).optional().default([]),
    keysIssuedCount: z.coerce.number().int().min(1, 'At least 1 key must be issued').max(20),
    keyNumbers: z.array(z.string().trim().max(32)).max(20).optional().default([]),
    preauthIntentId: objectId.optional().nullable(),
    cashDepositMinor: z.coerce.number().int().min(0).max(50_000_000).optional().default(0),
    waiveEarlyCheckInFee: z.boolean().optional().default(false),
    earlyCheckInWaiveReason: z.string().trim().max(300).optional().default(''),
    applyEarlyCheckInFee: z.boolean().optional(),
    notes: z.string().trim().max(1000).optional().default(''),
  }),
};

export const walkInPaymentIntentSchema = {
  body: z.object({
    branchId: objectId.optional(),
    roomTypeId: objectId,
    ratePlanId: objectId.optional().nullable(),
    checkIn: isoDateString,
    checkOut: isoDateString,
    adults: z.coerce.number().int().min(1).max(12).optional().default(2),
    children: z.coerce.number().int().min(0).max(12).optional().default(0),
    quantity: z.coerce.number().int().min(1).max(10).optional().default(1),
    purpose: z.enum(['deposit', 'preauth', 'full']).optional().default('preauth'),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  }),
};

export const walkInCheckInSchema = {
  body: z.object({
    branchId: objectId.optional(),
    guestId: objectId.optional(),
    guest: z
      .object({
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        email: z.string().trim().email().optional().or(z.literal('')),
        phone: z.string().trim().min(5).max(40),
      })
      .optional(),
    roomTypeId: objectId,
    ratePlanId: objectId.optional().nullable(),
    roomIds: z.array(objectId).min(1, 'Select at least one Ready or Available room').max(10),
    checkIn: isoDateString,
    checkOut: isoDateString,
    adults: z.coerce.number().int().min(1).max(12).optional().default(2),
    children: z.coerce.number().int().min(0).max(12).optional().default(0),
    promoCode: z.string().trim().max(40).optional().nullable(),
    specialRequests: z.string().trim().max(1000).optional().default(''),
    idDocument: idDocumentInputSchema,
    additionalGuests: z.array(additionalGuestSchema).max(15).optional().default([]),
    keysIssuedCount: z.coerce.number().int().min(1).max(20).default(1),
    keyNumbers: z.array(z.string().trim().max(32)).max(20).optional().default([]),
    paymentMethod: z.enum(['Card', 'Cash', 'PayAtHotel', 'CorporateAccount']).default('Cash'),
    cashPaidMinor: z.coerce.number().int().min(0).max(50_000_000).optional().default(0),
    preauthIntentId: objectId.optional().nullable(),
    waiveEarlyCheckInFee: z.boolean().optional().default(false),
    earlyCheckInWaiveReason: z.string().trim().max(300).optional().default(''),
  }),
};

export const frontDeskPaymentIntentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    purpose: z.enum(['preauth', 'deposit', 'folio']).default('folio'),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  }),
};

export const folioChargeSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    category: z.enum([
      'Room',
      'Tax',
      'ServiceCharge',
      'RoomService',
      'Spa',
      'Minibar',
      'Penalty',
      'Discount',
      'Adjustment',
    ]),
    description: z.string().trim().min(2, 'Charge description is required').max(200),
    quantity: z.coerce.number().int().min(1).max(50).optional().default(1),
    unitPriceMinor: z.coerce.number().int().min(-50_000_000).max(50_000_000),
    taxMinor: z.coerce.number().int().min(0).max(10_000_000).optional().default(0),
  }),
};

export const folioPaymentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    amountMinor: z.coerce.number().int().min(1, 'Payment amount must be greater than zero'),
    method: z.enum(['Cash', 'BankTransfer', 'CorporateAccount', 'Card']),
    notes: z.string().trim().max(300).optional().default(''),
  }),
};

export const checkOutSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    keysReturnedCount: z.coerce.number().int().min(0).max(20).optional().default(0),
    keysReturnNotes: z.string().trim().max(300).optional().default(''),
    applyLateCheckoutFee: z.boolean().optional(),
    waiveLateCheckoutFee: z.boolean().optional().default(false),
    lateFeeWaiveReason: z.string().trim().max(300).optional().default(''),
    overrideBalance: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
    sendFeedbackRequest: z.boolean().optional().default(true),
  }),
};

export const lateCheckoutRequestSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    requestedTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24h time format (e.g. 15:00)'),
    reason: z.string().trim().max(400).optional().default(''),
  }),
};

export const lateCheckoutDecisionSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    decision: z.enum(['Approved', 'Declined']),
    waiveFee: z.boolean().optional().default(false),
    feeMinor: z.coerce.number().int().min(0).max(500_000).optional(),
    reviewNotes: z.string().trim().max(400).optional().default(''),
  }),
};

export const roomChangeSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    fromRoomId: objectId.optional(),
    targetRoomId: objectId,
    complimentaryUpgrade: z.boolean().optional().default(false),
    reason: z.string().trim().min(2, 'Room change reason is required').max(400),
  }),
};

export const extendStaySchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    newCheckOut: isoDateString,
    reason: z.string().trim().max(400).optional().default(''),
  }),
};

export const earlyDepartureSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    newCheckOut: isoDateString,
    earlyDepartureFeeMinor: z.coerce.number().int().min(0).max(5_000_000).optional().default(0),
    waiveFee: z.boolean().optional().default(false),
    reason: z.string().trim().min(2, 'Early departure reason is required').max(400),
  }),
};

export const listHandoversQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    status: z.enum(['Pending', 'Acknowledged']).optional(),
  }),
};

export const createHandoverSchema = {
  body: z.object({
    branchId: objectId.optional(),
    shiftName: z.enum(['Morning', 'Evening', 'Night']),
    notes: z.string().trim().min(3, 'Handover notes are required').max(2000),
    openIssuesCount: z.coerce.number().int().min(0).max(500).optional().default(0),
  }),
};

export const acknowledgeHandoverSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    acknowledgementNotes: z.string().trim().max(1000).optional().default(''),
  }),
};
