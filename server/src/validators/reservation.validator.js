import { z } from 'zod';
import { BOOKING_SOURCES, BOOKING_STATUSES } from '../models/constants.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const bookingIdParamSchema = {
  params: z.object({ id: objectId }),
};

const lineItemSchema = z.object({
  roomTypeId: objectId,
  quantity: z.coerce.number().int().min(1).max(20).default(1),
  ratePlanId: objectId.nullable().optional(),
  adults: z.coerce.number().int().min(1).max(40).optional(),
  children: z.coerce.number().int().min(0).max(40).optional(),
  childAges: z.array(z.coerce.number().int().min(0).max(17)).optional(),
  assignedRoomIds: z.array(objectId).max(20).optional(),
});

const contactSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
});

export const createBookingSchema = {
  body: z
    .object({
      branchId: objectId,
      guestId: objectId.optional(),
      contact: contactSchema.optional(),
      roomTypeId: objectId.optional(),
      ratePlanId: objectId.nullable().optional(),
      quantity: z.coerce.number().int().min(1).max(20).optional().default(1),
      lines: z.array(lineItemSchema).min(1).max(20).optional(),
      checkIn: z.string().min(1, 'Check-in date is required'),
      checkOut: z.string().min(1, 'Check-out date is required'),
      adults: z.coerce.number().int().min(1).max(40).optional().default(2),
      children: z.coerce.number().int().min(0).max(40).optional().default(0),
      childAges: z.array(z.coerce.number().int().min(0).max(17)).optional(),
      promoCode: z.string().trim().max(40).nullable().optional(),
      companyCode: z.string().trim().max(32).nullable().optional(),
      loyaltyTier: z.string().trim().max(32).nullable().optional(),
      specialRequests: z.string().trim().max(1000).optional().default(''),
      extras: z
        .array(
          z.object({
            code: z.enum(['Breakfast', 'AirportPickup', 'LateCheckout']),
            quantity: z.coerce.number().int().min(1).max(30).optional(),
          })
        )
        .optional()
        .default([]),
      consents: z
        .object({
          termsAccepted: z.boolean().optional().default(false),
          marketingEmail: z.boolean().optional().default(false),
        })
        .optional(),
      paymentMethod: z
        .enum(['Card', 'PayAtHotel', 'Cash', 'BankTransfer', 'CorporateAccount'])
        .optional()
        .default('PayAtHotel'),
      cashPaymentMode: z.enum(['deposit', 'full']).optional(),
      confirmImmediately: z.boolean().optional().default(false),
      source: z.enum(BOOKING_SOURCES).optional(),
      isGroup: z.boolean().optional().default(false),
      groupName: z.string().trim().max(120).optional().default(''),
      groupCode: z.string().trim().max(24).optional().default(''),
      assignedRoomIds: z.array(objectId).max(20).optional(),
    })
    .refine((b) => Boolean(b.roomTypeId) || (Array.isArray(b.lines) && b.lines.length > 0), {
      message: 'Provide roomTypeId or at least one room line',
      path: ['lines'],
    }),
};

export const listBookingsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    source: z.enum(BOOKING_SOURCES).optional(),
    branch: objectId.optional(),
    branchId: objectId.optional(),
    search: z.string().trim().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    sort: z.string().optional(),
  }),
};

export const modifyBookingSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    checkIn: z.string().min(1).optional(),
    checkOut: z.string().min(1).optional(),
    roomTypeId: objectId.optional(),
    ratePlanId: objectId.nullable().optional(),
    quantity: z.coerce.number().int().min(1).max(20).optional(),
    lines: z.array(lineItemSchema).min(1).max(20).optional(),
    adults: z.coerce.number().int().min(1).max(40).optional(),
    children: z.coerce.number().int().min(0).max(40).optional(),
    promoCode: z.string().trim().max(40).nullable().optional(),
    companyCode: z.string().trim().max(32).nullable().optional(),
    loyaltyTier: z.string().trim().max(32).nullable().optional(),
    specialRequests: z.string().trim().max(1000).optional(),
  }),
};

export const specialRequestsSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    specialRequests: z.string().trim().max(1000),
  }),
};

export const cancelBookingSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    reason: z.string().trim().max(400).optional().default(''),
  }),
};

export const confirmBookingSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    method: z.enum(['PayAtHotel']).optional().default('PayAtHotel'),
  }),
};

export const assignRoomSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    lineId: objectId.nullable().optional(),
    roomIds: z.array(objectId).max(20),
  }),
};

export const transitionBookingStatusSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    status: z.enum(BOOKING_STATUSES),
    reason: z.string().trim().max(400).optional().default(''),
  }),
};

export const calendarQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    startDate: z.string().trim().optional(),
    days: z.coerce
      .number()
      .int()
      .refine((v) => [7, 14, 30].includes(v), {
        message: 'Calendar zoom must be 7, 14, or 30 days',
      })
      .optional(),
    roomTypeId: objectId.optional(),
    floor: z.coerce.number().int().optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    search: z.string().trim().optional(),
  }),
};

export const dayListsQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    date: z.string().trim().optional(),
    type: z.enum(['all', 'arrivals', 'departures', 'inhouse']).optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    roomTypeId: objectId.optional(),
    vipOnly: z.enum(['true', 'false']).optional(),
    search: z.string().trim().optional(),
  }),
};

export const moveBookingSchema = {
  params: z.object({ id: objectId }),
  body: z
    .object({
      lineId: objectId.nullable().optional(),
      fromRoomId: objectId.nullable().optional(),
      targetRoomId: objectId.nullable().optional(),
      checkIn: z.string().trim().min(1).optional(),
      checkOut: z.string().trim().min(1).optional(),
      allowCategoryChange: z.boolean().optional().default(true),
    })
    .refine(
      (b) => Boolean(b.targetRoomId || b.checkIn || b.checkOut),
      'Provide targetRoomId, checkIn, or checkOut to move or resize'
    ),
};

export const addBookingNoteSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    note: z.string().trim().min(1, 'Note cannot be empty').max(1000),
  }),
};

export const convertToGroupSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    groupName: z.string().trim().min(1).max(120).optional(),
    groupCode: z.string().trim().max(24).optional(),
    additionalLines: z.array(lineItemSchema).min(1).max(20).optional(),
    lines: z.array(lineItemSchema).min(1).max(20).optional(),
  }),
};
