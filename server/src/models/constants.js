export const USER_ROLES = [
  'Super Admin',
  'Branch Manager',
  'Receptionist',
  'Housekeeping Supervisor',
  'Housekeeping Staff',
  'Maintenance Technician',
  'Accountant',
  'Service Staff',
  'Guest',
];

export const USER_STATUSES = ['Active', 'Inactive', 'Locked', 'Pending'];

export const ROOM_STATUSES = [
  'Available',
  'Reserved',
  'Occupied',
  'Dirty',
  'Cleaning',
  'Ready',
  'Maintenance',
  'Out of Order',
];

export const BOOKING_STATUSES = [
  'Pending',
  'Confirmed',
  'Checked-in',
  'Checked-out',
  'Cancelled',
  'No-show',
];

export const BOOKING_SOURCES = ['Web', 'FrontDesk', 'Phone', 'Corporate', 'WalkIn'];

export const FOLIO_STATUSES = ['Open', 'Settled', 'Closed'];

export const PAYMENT_METHODS = [
  'Card',
  'Cash',
  'BankTransfer',
  'CorporateAccount',
  'LoyaltyPoints',
];

export const PAYMENT_STATUSES = [
  'Pending',
  'Succeeded',
  'Failed',
  'Refunded',
  'Partially Refunded',
];

export const INVOICE_STATUSES = [
  'Draft',
  'Proforma',
  'Finalised',
  'PartiallyCredited',
  'Credited',
  'Voided',
];

export const TASK_STATUSES = [
  'Pending',
  'Assigned',
  'In Progress',
  'Completed',
  'Inspected',
  'Rejected',
  'Rework',
];

export const TASK_TYPES = [
  'CheckoutClean',
  'Stayover',
  'DeepClean',
  'Turndown',
  'Inspection',
  'SpecialRequest',
];

export const HOUSEKEEPING_PRIORITY_TAGS = [
  'VIPArrival',
  'EarlyCheckIn',
  'MakeUpRoom',
  'Checkout',
  'Standard',
];

export const MAINTENANCE_CATEGORIES = [
  'Plumbing',
  'Electrical',
  'HVAC',
  'Carpentry',
  'IT',
  'Safety',
  'General',
];

export const TICKET_STATUSES = [
  'New',
  'Open',
  'Assigned',
  'In Progress',
  'Waiting for Parts',
  'Waiting Parts',
  'Resolved',
  'Verified',
  'Closed',
  'Reopened',
];

export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const SERVICE_CATEGORIES = [
  'RoomService',
  'InRoomDining',
  'Laundry',
  'Spa',
  'Transport',
  'Amenities',
  'WakeUpCall',
  'TableReservation',
  'Concierge',
];

export const SERVICE_DEPARTMENTS = ['Kitchen', 'Laundry', 'Spa', 'Transport', 'FrontDesk'];

export const SERVICE_REQUEST_STATUSES = [
  'Requested',
  'Pending',
  'Accepted',
  'Preparing',
  'In Progress',
  'Delivered',
  'Cancelled',
];

export const TRANSPORT_STATUSES = [
  'Requested',
  'Confirmed',
  'DriverAssigned',
  'EnRoute',
  'Completed',
  'Cancelled',
];

export const integerMinorField = (required = true, min = 0) => ({
  type: Number,
  required,
  min,
  validate: {
    validator: (v) => v === undefined || v === null || Number.isInteger(v),
    message: '{PATH} must be an integer in minor currency units',
  },
});
