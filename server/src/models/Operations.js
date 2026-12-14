import mongoose from 'mongoose';
import {
  HOUSEKEEPING_PRIORITY_TAGS,
  MAINTENANCE_CATEGORIES,
  PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  TICKET_STATUSES,
  integerMinorField,
} from './constants.js';

const checklistTemplateSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    name: { type: String, required: true, trim: true },
    taskType: {
      type: String,
      enum: TASK_TYPES,
      required: true,
    },
    items: [
      {
        label: { type: String, required: true, trim: true },
        required: { type: Boolean, default: true },
      },
    ],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

checklistTemplateSchema.index({ branch: 1, taskType: 1, roomType: 1 });

const housekeepingTaskSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
    taskType: {
      type: String,
      enum: TASK_TYPES,
      default: 'CheckoutClean',
    },
    status: { type: String, enum: TASK_STATUSES, default: 'Pending' },
    priority: { type: String, enum: PRIORITIES, default: 'Medium' },
    priorityTag: { type: String, enum: HOUSEKEEPING_PRIORITY_TAGS, default: 'Standard' },
    priorityScore: { type: Number, default: 20 },
    floor: { type: Number, default: null },
    shiftDate: { type: String, trim: true, default: '' },
    sourceType: { type: String, trim: true, default: 'Manual' },
    sourceRef: { type: String, trim: true, default: '' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedAt: { type: Date, default: null },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    checklist: [
      {
        label: { type: String, required: true },
        required: { type: Boolean, default: true },
        checked: { type: Boolean, default: false },
      },
    ],
    notes: { type: String, trim: true, default: '' },
    photos: [
      {
        url: { type: String, required: true },
        originalName: { type: String, default: '' },
        caption: { type: String, trim: true, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    scheduledFor: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    actualMinutes: { type: Number, min: 0, default: null },
    inspectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    inspectedAt: { type: Date, default: null },
    inspectionNotes: { type: String, trim: true, default: '' },
    rejectionCount: { type: Number, min: 0, default: 0 },
    rejectionHistory: [
      {
        rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        comment: { type: String, required: true, trim: true },
        rejectedAt: { type: Date, default: Date.now },
      },
    ],
    dndSkipped: { type: Boolean, default: false },
    dndSkippedAt: { type: Date, default: null },
    dndSkippedReason: { type: String, trim: true, default: '' },
    maintenanceTickets: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MaintenanceTicket' }],
    consumablesUsed: [
      {
        supplyItem: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplyItem', default: null },
        name: { type: String, required: true, trim: true },
        quantity: { type: Number, min: 0, default: 0 },
      },
    ],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

housekeepingTaskSchema.index({ assignedTo: 1, status: 1 });
housekeepingTaskSchema.index({ branch: 1, status: 1, priorityScore: -1, scheduledFor: 1 });
housekeepingTaskSchema.index({ room: 1, status: 1 });
housekeepingTaskSchema.index({ branch: 1, shiftDate: 1, status: 1 });
housekeepingTaskSchema.index(
  { branch: 1, sourceType: 1, sourceRef: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceRef: { $gt: '' } },
  }
);

const maintenanceTicketSchema = new mongoose.Schema(
  {
    ticketNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    sourceTask: { type: mongoose.Schema.Types.ObjectId, ref: 'HousekeepingTask', default: null },
    sourceSchedule: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PreventiveSchedule',
      default: null,
    },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', default: null },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
    reportedByRole: { type: String, trim: true, default: '' },
    location: { type: String, trim: true, default: '' },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: MAINTENANCE_CATEGORIES,
      default: 'General',
    },
    severity: {
      type: String,
      enum: ['Minor', 'Moderate', 'Major', 'Critical'],
      default: 'Moderate',
    },
    priority: { type: String, enum: PRIORITIES, default: 'Medium' },
    status: { type: String, enum: TICKET_STATUSES, default: 'New' },
    responseSlaDueAt: { type: Date, default: null },
    resolutionSlaDueAt: { type: Date, default: null },
    slaDueAt: { type: Date, required: true },
    firstRespondedAt: { type: Date, default: null },
    slaResponseBreached: { type: Boolean, default: false },
    slaResolutionBreached: { type: Boolean, default: false },
    escalatedAt: { type: Date, default: null },
    escalatedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    roomOutOfOrder: { type: Boolean, default: false },
    roomImpact: {
      type: String,
      enum: ['None', 'Maintenance', 'Out of Order'],
      default: 'None',
    },
    expectedReturnDate: { type: Date, default: null },
    oooBlockId: { type: mongoose.Schema.Types.ObjectId, default: null },
    conflictingBookingsSnapshot: [
      {
        bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
        reference: { type: String, trim: true, default: '' },
        guestName: { type: String, trim: true, default: '' },
        checkIn: { type: Date, default: null },
        checkOut: { type: Date, default: null },
        suggestedRoomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
        suggestedRoomNumber: { type: String, trim: true, default: '' },
      },
    ],
    photos: [
      {
        url: { type: String, required: true },
        originalName: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    comments: [
      {
        author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        body: { type: String, required: true, trim: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    workLog: [
      {
        technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        summary: { type: String, required: true, trim: true },
        minutesSpent: { type: Number, min: 1, default: 15 },
        partsUsed: [
          {
            name: { type: String, required: true, trim: true },
            quantity: { type: Number, min: 1, default: 1 },
          },
        ],
        costMinor: { ...integerMinorField(false, 0), default: 0 },
        loggedAt: { type: Date, default: Date.now },
      },
    ],
    statusHistory: [
      {
        fromStatus: { type: String, trim: true, default: '' },
        toStatus: { type: String, enum: TICKET_STATUSES, required: true },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        reason: { type: String, trim: true, default: '' },
        changedAt: { type: Date, default: Date.now },
      },
    ],
    totalCostMinor: { ...integerMinorField(false, 0), default: 0 },
    totalMinutesSpent: { type: Number, min: 0, default: 0 },
    resolvedAt: { type: Date, default: null },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    reopenedCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true }
);

maintenanceTicketSchema.index({ branch: 1, status: 1, priority: 1 });
maintenanceTicketSchema.index({ assignedTo: 1, status: 1 });
maintenanceTicketSchema.index({ slaDueAt: 1, slaResolutionBreached: 1 });
maintenanceTicketSchema.index({ title: 'text', description: 'text', ticketNumber: 'text' });

const preventiveScheduleSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    location: { type: String, trim: true, default: '' },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    category: { type: String, enum: MAINTENANCE_CATEGORIES, default: 'General' },
    priority: { type: String, enum: PRIORITIES, default: 'Medium' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    frequencyDays: { type: Number, required: true, min: 1 },
    nextDueAt: { type: Date, required: true },
    lastRunAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

preventiveScheduleSchema.index({ branch: 1, nextDueAt: 1, isActive: 1 });

const shiftHandoverSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    shiftName: { type: String, enum: ['Morning', 'Evening', 'Night'], required: true },
    outgoingStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    incomingStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, required: true, trim: true, maxlength: 2000 },
    openIssuesCount: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: ['Pending', 'Acknowledged'], default: 'Pending' },
    acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    acknowledgedAt: { type: Date, default: null },
    acknowledgementNotes: { type: String, trim: true, maxlength: 1000, default: '' },
    snapshot: {
      arrivalsPending: { type: Number, min: 0, default: 0 },
      departuresPending: { type: Number, min: 0, default: 0 },
      inHouseCount: { type: Number, min: 0, default: 0 },
      pendingLateCheckouts: { type: Number, min: 0, default: 0 },
    },
    handedOverAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

shiftHandoverSchema.index({ branch: 1, handedOverAt: -1 });
shiftHandoverSchema.index({ branch: 1, status: 1, handedOverAt: -1 });

const cashUpMethodBreakdownSchema = new mongoose.Schema(
  {
    expectedMinor: integerMinorField(true, 0),
    countedMinor: integerMinorField(true, 0),
    varianceMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
  },
  { _id: false }
);

const cashUpSchema = new mongoose.Schema(
  {
    cashUpNumber: { type: String, trim: true, uppercase: true, default: '' },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    businessDate: { type: Date, default: null },
    shiftName: {
      type: String,
      enum: ['Morning', 'Evening', 'Night', 'FullDay'],
      default: 'FullDay',
    },
    shiftHandover: { type: mongoose.Schema.Types.ObjectId, ref: 'ShiftHandover', default: null },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expectedCashMinor: integerMinorField(true, 0),
    countedCashMinor: integerMinorField(true, 0),
    varianceMinor: integerMinorField(true, Number.MIN_SAFE_INTEGER),
    byMethod: {
      Cash: { type: cashUpMethodBreakdownSchema, default: undefined },
      Card: { type: cashUpMethodBreakdownSchema, default: undefined },
      BankTransfer: { type: cashUpMethodBreakdownSchema, default: undefined },
      CorporateAccount: { type: cashUpMethodBreakdownSchema, default: undefined },
    },
    notes: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['Balanced', 'Variance', 'Approved'], default: 'Balanced' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    reconciledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

cashUpSchema.index({ branch: 1, reconciledAt: -1 });
cashUpSchema.index({ branch: 1, businessDate: -1 });

const housekeepingAttendanceSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true, trim: true }, // YYYY-MM-DD in branch timezone
    status: { type: String, enum: ['Present', 'Absent'], default: 'Present' },
    reason: { type: String, trim: true, default: '' },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    redistributedCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true }
);

housekeepingAttendanceSchema.index({ branch: 1, staff: 1, date: 1 }, { unique: true });

const deepCleanScheduleSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    name: { type: String, required: true, trim: true },
    frequencyDays: { type: Number, required: true, min: 1, max: 365 },
    nextDueAt: { type: Date, required: true },
    lastRunAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

deepCleanScheduleSchema.index({ branch: 1, isActive: 1, nextDueAt: 1 });

const supplyItemSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    sku: { type: String, trim: true, uppercase: true, default: '' },
    category: {
      type: String,
      enum: ['Linen', 'Amenities', 'Cleaning'],
      default: 'Cleaning',
    },
    unit: { type: String, trim: true, default: 'pcs' },
    stockQty: { type: Number, min: 0, default: 0 },
    reorderLevel: { type: Number, min: 0, default: 10 },
    defaultUsagePerTask: {
      CheckoutClean: { type: Number, min: 0, default: 1 },
      Stayover: { type: Number, min: 0, default: 0 },
      DeepClean: { type: Number, min: 0, default: 2 },
      Turndown: { type: Number, min: 0, default: 0 },
      SpecialRequest: { type: Number, min: 0, default: 1 },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

supplyItemSchema.index({ branch: 1, name: 1 }, { unique: true });

const lostFoundItemSchema = new mongoose.Schema(
  {
    itemNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    task: { type: mongoose.Schema.Types.ObjectId, ref: 'HousekeepingTask', default: null },
    location: { type: String, trim: true, default: '' },
    itemName: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, default: '' },
    category: { type: String, trim: true, default: 'Personal' },
    foundBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    foundAt: { type: Date, default: Date.now },
    status: { type: String, enum: ['Logged', 'Claimed', 'Disposed'], default: 'Logged' },
    photos: [
      {
        url: { type: String, required: true },
        originalName: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    claimDetails: {
      claimedByName: { type: String, trim: true, default: '' },
      contact: { type: String, trim: true, default: '' },
      idReference: { type: String, trim: true, default: '' },
      notes: { type: String, trim: true, default: '' },
      returnedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      claimedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

lostFoundItemSchema.index({ branch: 1, status: 1, foundAt: -1 });

export const ChecklistTemplate =
  mongoose.models.ChecklistTemplate || mongoose.model('ChecklistTemplate', checklistTemplateSchema);
export const HousekeepingTask =
  mongoose.models.HousekeepingTask || mongoose.model('HousekeepingTask', housekeepingTaskSchema);
export const MaintenanceTicket =
  mongoose.models.MaintenanceTicket || mongoose.model('MaintenanceTicket', maintenanceTicketSchema);
export const PreventiveSchedule =
  mongoose.models.PreventiveSchedule ||
  mongoose.model('PreventiveSchedule', preventiveScheduleSchema);
export const ShiftHandover =
  mongoose.models.ShiftHandover || mongoose.model('ShiftHandover', shiftHandoverSchema);
export const CashUp = mongoose.models.CashUp || mongoose.model('CashUp', cashUpSchema);
export const HousekeepingAttendance =
  mongoose.models.HousekeepingAttendance ||
  mongoose.model('HousekeepingAttendance', housekeepingAttendanceSchema);
export const DeepCleanSchedule =
  mongoose.models.DeepCleanSchedule || mongoose.model('DeepCleanSchedule', deepCleanScheduleSchema);
export const SupplyItem =
  mongoose.models.SupplyItem || mongoose.model('SupplyItem', supplyItemSchema);
export const LostFoundItem =
  mongoose.models.LostFoundItem || mongoose.model('LostFoundItem', lostFoundItemSchema);
