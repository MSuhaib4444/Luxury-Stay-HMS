import { z } from 'zod';

export const SETTINGS_DEFINITIONS = {
  'general.hotelGroupName': {
    category: 'General',
    valueType: 'string',
    defaultValue: 'LuxuryStay Hospitality',
    description: 'Brand name displayed on guest communications and invoices',
    schema: z.string().trim().min(2).max(120),
  },
  'general.supportEmail': {
    category: 'General',
    valueType: 'string',
    defaultValue: 'concierge@luxurystay.example',
    description: 'Primary concierge & support email address',
    schema: z.string().trim().email(),
  },
  'general.defaultCurrency': {
    category: 'General',
    valueType: 'string',
    defaultValue: 'USD',
    description: 'Default ISO-4217 currency code',
    schema: z.string().trim().length(3).toUpperCase(),
  },
  'general.defaultTimezone': {
    category: 'General',
    valueType: 'string',
    defaultValue: 'UTC',
    description: 'Default IANA timezone when a branch has not specified one',
    schema: z.string().trim().min(2).max(60),
  },

  'finance.tourismFeeMinor': {
    category: 'TaxesAndCharges',
    valueType: 'number',
    defaultValue: 0,
    description: 'Fixed city/tourism levy in minor currency units',
    schema: z.number().int().min(0).max(500_000),
  },
  'finance.tourismFeePer': {
    category: 'TaxesAndCharges',
    valueType: 'string',
    defaultValue: 'Night',
    description: 'Basis for applying tourism levy',
    schema: z.enum(['Night', 'Stay', 'PersonNight']),
  },
  'finance.roundingRule': {
    category: 'TaxesAndCharges',
    valueType: 'string',
    defaultValue: 'HalfUp',
    description: 'Minor-unit rounding mode for tax and rate calculations',
    schema: z.enum(['HalfUp', 'Floor', 'Ceil']),
  },
  'finance.managerApprovalThresholdMinor': {
    category: 'TaxesAndCharges',
    valueType: 'number',
    defaultValue: 10000,
    description:
      'Minor-unit threshold above which charge voids, adjustments, and refunds require manager approval',
    schema: z.number().int().min(0).max(50_000_000),
  },
  'finance.autoFinalizeInvoiceOnCheckout': {
    category: 'TaxesAndCharges',
    valueType: 'boolean',
    defaultValue: true,
    description: 'Automatically finalise and email the guest invoice when check-out completes',
    schema: z.boolean(),
  },

  'booking.holdMinutes': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 15,
    description: 'Minutes an online checkout hold reserves room inventory',
    schema: z.number().int().min(5).max(120),
  },
  'booking.advanceBookingDays': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 365,
    description: 'Maximum days in advance guests may book online',
    schema: z.number().int().min(1).max(730),
  },
  'booking.minStayNights': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 1,
    description: 'Default minimum length of stay in nights',
    schema: z.number().int().min(1).max(30),
  },
  'booking.maxStayNights': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 30,
    description: 'Maximum length of stay per reservation in nights',
    schema: z.number().int().min(1).max(365),
  },
  'booking.overbookingBuffer': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 0,
    description: 'Overbooking buffer rooms (defaults to 0 for strict zero overbooking)',
    schema: z.number().int().min(0).max(20),
  },
  'booking.noShowCutoffHours': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 6,
    description: 'Hours after branch check-in time when unarrived bookings are marked No-show',
    schema: z.number().int().min(1).max(24),
  },
  'frontDesk.securityDepositMinor': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 15000,
    description: 'Default incidental security pre-authorisation amount in minor units',
    schema: z.number().int().min(0).max(50_000_000),
  },
  'frontDesk.earlyCheckInFeeMinor': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 5000,
    description: 'Default early check-in fee in minor units when arriving before check-in time',
    schema: z.number().int().min(0).max(10_000_000),
  },
  'frontDesk.lateCheckoutFeeMinor': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 5000,
    description: 'Default late check-out fee in minor units when departing after check-out time',
    schema: z.number().int().min(0).max(10_000_000),
  },
  'feedback.lowRatingThreshold': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 3,
    description:
      'Overall or service rating at or below which a manager complaint follow-up task is created automatically',
    schema: z.number().int().min(1).max(5),
  },
  'feedback.complaintSlaHours': {
    category: 'Booking',
    valueType: 'number',
    defaultValue: 24,
    description: 'Target hours to resolve a low-rating complaint follow-up task',
    schema: z.number().int().min(1).max(168),
  },

  'auth.passwordMinLength': {
    category: 'Security',
    valueType: 'number',
    defaultValue: 8,
    description: 'Minimum password character length',
    schema: z.number().int().min(8).max(64),
  },
  'auth.sessionIdleMinutes': {
    category: 'Security',
    valueType: 'number',
    defaultValue: 25,
    description: 'Inactivity timeout before console session warning',
    schema: z.number().int().min(5).max(240),
  },
  'auth.lockoutThreshold': {
    category: 'Security',
    valueType: 'number',
    defaultValue: 5,
    description: 'Failed login attempts before temporary account lockout',
    schema: z.number().int().min(3).max(15),
  },
  'auth.lockoutDurationMinutes': {
    category: 'Security',
    valueType: 'number',
    defaultValue: 15,
    description: 'Minutes an account remains locked after exceeding threshold',
    schema: z.number().int().min(5).max(120),
  },
  'auth.enforceAdmin2FA': {
    category: 'Security',
    valueType: 'boolean',
    defaultValue: false,
    description: 'Require email OTP verification for Super Admin and Branch Manager sign-ins',
    schema: z.boolean(),
  },

  'governance.auditRetentionDays': {
    category: 'Governance',
    valueType: 'number',
    defaultValue: 730,
    description: 'Days before historical audit log entries expire',
    schema: z.number().int().min(30).max(3650),
  },
  'governance.logRetentionDays': {
    category: 'Governance',
    valueType: 'number',
    defaultValue: 30,
    description: 'Days to retain application log files before cleanup',
    schema: z.number().int().min(7).max(365),
  },
  'governance.inactiveGuestRetentionDays': {
    category: 'Governance',
    valueType: 'number',
    defaultValue: 1095,
    description: 'Days before inactive guest consent artifacts without financial links expire',
    schema: z.number().int().min(90).max(3650),
  },
  'governance.backupRetentionCount': {
    category: 'Governance',
    valueType: 'number',
    defaultValue: 14,
    description: 'Number of compressed database backup archives to retain on disk',
    schema: z.number().int().min(1).max(90),
  },
  'system.maintenanceMode': {
    category: 'Governance',
    valueType: 'boolean',
    defaultValue: false,
    description: 'Enable scheduled maintenance mode banner and pause public checkout mutations',
    schema: z.boolean(),
  },
  'system.maintenanceMessage': {
    category: 'Governance',
    valueType: 'string',
    defaultValue: 'Scheduled system maintenance in progress. Public bookings will resume shortly.',
    description: 'Message displayed across site banners during maintenance windows',
    schema: z.string().max(300),
  },
  'system.maintenanceStartAt': {
    category: 'Governance',
    valueType: 'string',
    defaultValue: '',
    description: 'Optional ISO start timestamp for scheduled maintenance banner',
    schema: z.string().max(64),
  },
  'system.maintenanceEndAt': {
    category: 'Governance',
    valueType: 'string',
    defaultValue: '',
    description: 'Optional ISO end timestamp for scheduled maintenance banner',
    schema: z.string().max(64),
  },
};

export const SETTING_KEYS = Object.keys(SETTINGS_DEFINITIONS);

export function getGlobalDefaultsMap() {
  const out = {};
  for (const [key, def] of Object.entries(SETTINGS_DEFINITIONS)) {
    out[key] = def.defaultValue;
  }
  return out;
}
