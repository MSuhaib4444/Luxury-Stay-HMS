import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const extraItemSchema = z.object({
  code: z.enum(['Breakfast', 'AirportPickup', 'LateCheckout']),
  quantity: z.coerce.number().int().min(1).max(30).optional(),
});

export const publicRoomTypesQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    minOccupancy: z.coerce.number().int().min(1).max(20).optional(),
    maxRateMinor: z.coerce.number().int().min(0).optional(),
    amenity: z.string().trim().optional(),
    search: z.string().trim().max(100).optional(),
    sort: z
      .enum(['featured', 'price-asc', 'price-desc', 'size-desc'])
      .optional()
      .default('featured'),
  }),
};

export const publicRoomTypeDetailSchema = {
  params: z.object({
    idOrSlug: z.string().trim().min(1),
  }),
  query: z.object({
    branchId: objectId.optional(),
  }),
};

export const publicAvailabilityQuerySchema = {
  query: z.object({
    branchId: objectId,
    checkIn: z.string().trim().min(1, 'Check-in date is required'),
    checkOut: z.string().trim().min(1, 'Check-out date is required'),
    adults: z.coerce.number().int().min(1).max(16).optional().default(2),
    children: z.coerce.number().int().min(0).max(16).optional().default(0),
    promoCode: z.string().trim().max(40).optional(),
    sort: z
      .enum(['featured', 'price-asc', 'price-desc', 'remaining-desc', 'size-desc'])
      .optional()
      .default('featured'),
  }),
};

export const publicServicesQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    category: z.enum(['InRoomDining', 'Spa', 'Laundry', 'Transport', 'Concierge']).optional(),
  }),
};

export const contactEnquirySchema = {
  body: z.object({
    branchId: objectId.nullable().optional(),
    name: z.string().trim().min(2, 'Please enter your full name').max(120),
    email: z.string().trim().email('Please enter a valid email address'),
    phone: z.string().trim().max(40).optional().default(''),
    subject: z.string().trim().min(3, 'Please enter a subject').max(160),
    message: z
      .string()
      .trim()
      .min(10, 'Please share a brief message (at least 10 characters)')
      .max(3000),
  }),
};

export const createPublicHoldSchema = {
  body: z.object({
    branchId: objectId,
    roomTypeId: objectId,
    ratePlanId: objectId.nullable().optional(),
    checkIn: z.string().trim().min(1, 'Check-in date is required'),
    checkOut: z.string().trim().min(1, 'Check-out date is required'),
    quantity: z.coerce.number().int().min(1).max(10).optional().default(1),
    adults: z.coerce.number().int().min(1).max(20).optional().default(2),
    children: z.coerce.number().int().min(0).max(20).optional().default(0),
  }),
};

export const holdTokenParamSchema = {
  params: z.object({
    holdToken: z.string().trim().min(12).max(128),
  }),
};

export const createPublicBookingSchema = {
  body: z.object({
    holdToken: z.string().trim().min(12).max(128).optional(),
    branchId: objectId,
    roomTypeId: objectId,
    ratePlanId: objectId.nullable().optional(),
    quantity: z.coerce.number().int().min(1).max(10).optional().default(1),
    checkIn: z.string().trim().min(1, 'Check-in date is required'),
    checkOut: z.string().trim().min(1, 'Check-out date is required'),
    adults: z.coerce.number().int().min(1).max(20).optional().default(2),
    children: z.coerce.number().int().min(0).max(20).optional().default(0),
    promoCode: z.string().trim().max(40).nullable().optional(),
    extras: z.array(extraItemSchema).optional().default([]),
    specialRequests: z.string().trim().max(1000).optional().default(''),
    contact: z.object({
      firstName: z.string().trim().min(1, 'First name is required').max(80),
      lastName: z.string().trim().min(1, 'Last name is required').max(80),
      email: z.string().trim().email('Valid email address is required'),
      phone: z.string().trim().min(5, 'Phone number is required').max(40),
    }),
    consents: z
      .object({
        termsAccepted: z.boolean().optional().default(false),
        marketingEmail: z.boolean().optional().default(false),
      })
      .optional(),
    paymentMethod: z.enum(['Card', 'PayAtHotel']).optional().default('Card'),
  }),
};

export const updatePublicBookingSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    ratePlanId: objectId.nullable().optional(),
    promoCode: z.string().trim().max(40).nullable().optional(),
    extras: z.array(extraItemSchema).optional(),
    specialRequests: z.string().trim().max(1000).optional(),
    contact: z
      .object({
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        email: z.string().trim().email(),
        phone: z.string().trim().min(5).max(40),
      })
      .optional(),
    consents: z
      .object({
        termsAccepted: z.boolean().optional(),
        marketingEmail: z.boolean().optional(),
      })
      .optional(),
  }),
};

export const publicBookingIdSchema = {
  params: z.object({ id: objectId }),
};

export const confirmPublicBookingSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    termsAccepted: z.literal(true, {
      errorMap: () => ({ message: 'Please accept the booking terms and cancellation policy' }),
    }),
    marketingEmail: z.boolean().optional(),
    method: z.enum(['PayAtHotel']).optional().default('PayAtHotel'),
  }),
};

export const createPublicPaymentIntentSchema = {
  body: z.object({
    bookingId: objectId,
    mode: z.enum(['deposit', 'full']).optional().default('deposit'),
    method: z.enum(['Card', 'PayAtHotel']).optional().default('Card'),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
    termsAccepted: z.boolean().optional(),
    marketingEmail: z.boolean().optional(),
  }),
};

export const confirmPublicPaymentIntentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    method: z.enum(['Card', 'PayAtHotel']).optional().default('Card'),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
    cardholderName: z.string().trim().max(120).optional(),
    cardNumber: z.string().trim().max(32).optional(),
    expMonth: z.coerce.number().int().optional(),
    expYear: z.coerce.number().int().optional(),
    cvc: z.string().trim().max(6).optional(),
    billingEmail: z.string().trim().email().or(z.literal('')).optional(),
    threeDSCode: z.string().trim().max(12).optional(),
    termsAccepted: z.boolean().optional(),
    marketingEmail: z.boolean().optional(),
  }),
};

export const cookieConsentSchema = {
  body: z.object({
    essential: z.boolean().optional().default(true),
    analytics: z.boolean().optional().default(false),
    personalisation: z.boolean().optional().default(false),
    visitorKey: z.string().trim().max(120).optional().default(''),
    source: z.string().trim().max(40).optional().default('CookieBanner'),
  }),
};
