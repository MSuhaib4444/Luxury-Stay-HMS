import mongoose from 'mongoose';
import {
  SERVICE_CATEGORIES,
  SERVICE_DEPARTMENTS,
  SERVICE_REQUEST_STATUSES,
  TRANSPORT_STATUSES,
  integerMinorField,
} from './constants.js';

const serviceCatalogItemSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: {
      type: String,
      enum: SERVICE_CATEGORIES,
      required: true,
    },
    department: {
      type: String,
      enum: SERVICE_DEPARTMENTS,
      default: 'FrontDesk',
    },
    description: { type: String, trim: true, default: '' },
    priceMinor: integerMinorField(true, 0),
    taxable: { type: Boolean, default: true },
    taxTreatment: {
      type: String,
      enum: ['Taxable', 'TaxExempt', 'TaxInclusive'],
      default: 'Taxable',
    },
    prepMinutes: { type: Number, min: 0, default: 25 },
    imageUrl: { type: String, default: '' },
    dietaryTags: [{ type: String, trim: true }],
    availability: {
      alwaysAvailable: { type: Boolean, default: true },
      startTime: { type: String, trim: true, default: '00:00' },
      endTime: { type: String, trim: true, default: '23:59' },
      daysOfWeek: [{ type: Number, min: 0, max: 6 }],
    },
    sortOrder: { type: Number, default: 0 },
    isAvailable: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

serviceCatalogItemSchema.index({ branch: 1, category: 1, sortOrder: 1 });
serviceCatalogItemSchema.index({ branch: 1, department: 1, isActive: 1 });
serviceCatalogItemSchema.index({ name: 'text', description: 'text' });

const serviceRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    folio: { type: mongoose.Schema.Types.ObjectId, ref: 'Folio', default: null },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    category: {
      type: String,
      enum: SERVICE_CATEGORIES,
      default: 'RoomService',
    },
    department: {
      type: String,
      enum: SERVICE_DEPARTMENTS,
      default: 'FrontDesk',
    },
    isChargeable: { type: Boolean, default: true },
    items: [
      {
        catalogItem: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'ServiceCatalogItem',
          default: null,
        },
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPriceMinor: integerMinorField(true, 0),
        lineTotalMinor: integerMinorField(true, 0),
        taxTreatment: {
          type: String,
          enum: ['Taxable', 'TaxExempt', 'TaxInclusive'],
          default: 'Taxable',
        },
        billingCategory: { type: String, trim: true, default: 'Other' },
      },
    ],
    totalMinor: integerMinorField(true, 0),
    preferredTime: { type: Date, default: null },
    slaDueAt: { type: Date, default: null },
    status: { type: String, enum: SERVICE_REQUEST_STATUSES, default: 'Requested' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    acceptedAt: { type: Date, default: null },
    inProgressBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    inProgressAt: { type: Date, default: null },
    deliveredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deliveredAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, trim: true, default: '' },
    chargePosted: { type: Boolean, default: false },
    folioChargeIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Charge' }],
    notes: { type: String, trim: true, default: '' },
    sourceType: { type: String, trim: true, default: '' },
    sourceRef: { type: String, trim: true, default: '' },
    occasionTag: { type: String, trim: true, default: '' },
    transportDetails: {
      pickupTime: { type: Date, default: null },
      flightNumber: { type: String, trim: true, uppercase: true, default: '' },
      vehicleType: { type: String, trim: true, default: '' },
      pickupLocation: { type: String, trim: true, default: '' },
      dropoffLocation: { type: String, trim: true, default: '' },
      driverName: { type: String, trim: true, default: '' },
      driverPhone: { type: String, trim: true, default: '' },
      transportStatus: {
        type: String,
        enum: TRANSPORT_STATUSES,
        default: 'Requested',
      },
    },
    serviceRating: {
      rating: { type: Number, min: 1, max: 5, default: null },
      comment: { type: String, trim: true, maxlength: 1000, default: '' },
      ratedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      ratedAt: { type: Date, default: null },
    },
    statusHistory: [
      {
        fromStatus: { type: String, trim: true, default: '' },
        toStatus: { type: String, enum: SERVICE_REQUEST_STATUSES, required: true },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        reason: { type: String, trim: true, default: '' },
        changedAt: { type: Date, default: Date.now },
      },
    ],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

serviceRequestSchema.index({ branch: 1, status: 1, createdAt: -1 });
serviceRequestSchema.index({ branch: 1, department: 1, status: 1 });
serviceRequestSchema.index({ booking: 1, status: 1 });
serviceRequestSchema.index(
  { branch: 1, sourceType: 1, sourceRef: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceType: { $gt: '' }, sourceRef: { $gt: '' } },
  }
);

const wakeUpCallSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    scheduledAt: { type: Date, required: true },
    recurrence: { type: String, enum: ['Once', 'Daily', 'Weekdays'], default: 'Once' },
    recurrenceUntil: { type: Date, default: null },
    status: {
      type: String,
      enum: ['Scheduled', 'Due', 'Completed', 'Missed', 'Cancelled'],
      default: 'Scheduled',
    },
    dueNotifiedAt: { type: Date, default: null },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    completedAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

wakeUpCallSchema.index({ branch: 1, status: 1, scheduledAt: 1 });

const feedbackRequestTokenSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    tokenHash: { type: String, required: true, unique: true, trim: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    feedback: { type: mongoose.Schema.Types.ObjectId, ref: 'Feedback', default: null },
    emailSentTo: { type: String, trim: true, lowercase: true, default: '' },
    sentAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

feedbackRequestTokenSchema.index({ booking: 1, usedAt: 1 });
feedbackRequestTokenSchema.index({ branch: 1, expiresAt: 1 });

const complaintTaskSchema = new mongoose.Schema(
  {
    isComplaint: { type: Boolean, default: false },
    taskNumber: { type: String, trim: true, uppercase: true, default: '' },
    status: {
      type: String,
      enum: ['None', 'Open', 'InProgress', 'Resolved'],
      default: 'None',
    },
    priority: {
      type: String,
      enum: ['Normal', 'High', 'Urgent'],
      default: 'Normal',
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    dueAt: { type: Date, default: null },
    actionPlan: { type: String, trim: true, maxlength: 1000, default: '' },
    resolutionNotes: { type: String, trim: true, maxlength: 1000, default: '' },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { _id: false }
);

const feedbackSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    serviceRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceRequest', default: null },
    sourceType: {
      type: String,
      enum: ['PostStay', 'InStay', 'ServiceRating'],
      default: 'PostStay',
    },
    department: { type: String, trim: true, default: 'General' },
    staffInvolved: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    overallRating: { type: Number, required: true, min: 1, max: 5 },
    categoryRatings: {
      cleanliness: { type: Number, min: 1, max: 5 },
      staff: { type: Number, min: 1, max: 5 },
      comfort: { type: Number, min: 1, max: 5 },
      food: { type: Number, min: 1, max: 5 },
      value: { type: Number, min: 1, max: 5 },
      location: { type: Number, min: 1, max: 5 },
      service: { type: Number, min: 1, max: 5 },
      dining: { type: Number, min: 1, max: 5 },
    },
    recommendScore: { type: Number, min: 0, max: 10, default: null },
    npsCategory: {
      type: String,
      enum: ['Promoter', 'Passive', 'Detractor', null],
      default: null,
    },
    comment: { type: String, trim: true, maxlength: 2000, default: '' },
    consentToPublish: { type: Boolean, default: false },
    sentimentScore: { type: Number, default: 0 },
    sentimentLabel: {
      type: String,
      enum: ['Positive', 'Neutral', 'Negative'],
      default: 'Neutral',
    },
    themes: [{ type: String, trim: true }],
    positiveThemes: [{ type: String, trim: true }],
    negativeThemes: [{ type: String, trim: true }],
    status: {
      type: String,
      enum: ['New', 'Reviewed', 'ActionRequired', 'Resolved'],
      default: 'New',
    },
    moderationStatus: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    moderatedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 400, default: '' },
    isFeatured: { type: Boolean, default: false },
    managerResponse: {
      body: { type: String, trim: true, maxlength: 2000, default: '' },
      visibility: { type: String, enum: ['Public', 'Private'], default: 'Public' },
      respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      respondedAt: { type: Date, default: null },
      emailSentAt: { type: Date, default: null },
    },
    responseMinutes: { type: Number, min: 0, default: null },
    followUpTask: { type: String, trim: true, default: '' },
    complaintTask: { type: complaintTaskSchema, default: () => ({}) },
    isPublished: { type: Boolean, default: false },
    publishedAt: { type: Date, default: null },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

feedbackSchema.pre('validate', function syncFeedbackFields(next) {
  if (this.categoryRatings) {
    if (this.categoryRatings.staff == null && this.categoryRatings.service != null) {
      this.categoryRatings.staff = this.categoryRatings.service;
    }
    if (this.categoryRatings.food == null && this.categoryRatings.dining != null) {
      this.categoryRatings.food = this.categoryRatings.dining;
    }
  }
  if (this.recommendScore != null && !this.npsCategory) {
    this.npsCategory =
      this.recommendScore >= 9 ? 'Promoter' : this.recommendScore >= 7 ? 'Passive' : 'Detractor';
  }
  if (
    this.isNew &&
    this.isPublished === true &&
    !this.isModified('moderationStatus') &&
    !this.isModified('consentToPublish')
  ) {
    this.moderationStatus = 'Approved';
    this.consentToPublish = true;
  }
  next();
});

feedbackSchema.index(
  { booking: 1, sourceType: 1 },
  { unique: true, partialFilterExpression: { sourceType: 'PostStay' } }
);
feedbackSchema.index({ branch: 1, overallRating: 1, createdAt: -1 });
feedbackSchema.index({ branch: 1, status: 1 });
feedbackSchema.index({ branch: 1, moderationStatus: 1, isPublished: 1, createdAt: -1 });
feedbackSchema.index({ branch: 1, 'complaintTask.isComplaint': 1, 'complaintTask.status': 1 });
feedbackSchema.index({ isPublished: 1, moderationStatus: 1, consentToPublish: 1, createdAt: -1 });

export const ServiceCatalogItem =
  mongoose.models.ServiceCatalogItem ||
  mongoose.model('ServiceCatalogItem', serviceCatalogItemSchema);
export const ServiceRequest =
  mongoose.models.ServiceRequest || mongoose.model('ServiceRequest', serviceRequestSchema);
export const WakeUpCall =
  mongoose.models.WakeUpCall || mongoose.model('WakeUpCall', wakeUpCallSchema);
export const FeedbackRequestToken =
  mongoose.models.FeedbackRequestToken ||
  mongoose.model('FeedbackRequestToken', feedbackRequestTokenSchema);
export const Feedback = mongoose.models.Feedback || mongoose.model('Feedback', feedbackSchema);
