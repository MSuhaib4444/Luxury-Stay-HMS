import mongoose from 'mongoose';
import { ROOM_STATUSES, integerMinorField } from './constants.js';

const amenitySchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    icon: { type: String, trim: true, default: 'Sparkles' },
    category: {
      type: String,
      enum: ['Room', 'Bath', 'Wellness', 'Tech', 'Dining'],
      default: 'Room',
    },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const roomTypeSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    description: { type: String, trim: true, default: '' },
    maxAdults: { type: Number, required: true, min: 1, default: 2 },
    maxChildren: { type: Number, min: 0, default: 1 },
    maxOccupancy: { type: Number, required: true, min: 1, default: 3 },
    bedConfig: { type: String, trim: true, default: '1 King Bed' },
    sizeSqm: { type: Number, min: 10, default: 38 },
    view: { type: String, trim: true, default: '' },
    baseRateMinor: integerMinorField(true, 0),
    includedAdults: { type: Number, min: 1, default: 2 },
    extraAdultMinor: { ...integerMinorField(false, 0), default: 0 },
    extraChildMinor: { ...integerMinorField(false, 0), default: 0 },
    childFreeAge: { type: Number, min: 0, max: 18, default: 12 },
    amenities: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Amenity' }],
    images: [
      {
        url: { type: String, required: true },
        alt: { type: String, default: '' },
        isPrimary: { type: Boolean, default: false },
      },
    ],
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

roomTypeSchema.index({ branch: 1, code: 1 }, { unique: true });
roomTypeSchema.index({ branch: 1, slug: 1 }, { unique: true });
roomTypeSchema.index({ branch: 1, isActive: 1, isArchived: 1 });
roomTypeSchema.index({ name: 'text', description: 'text' });

const roomStatusHistorySchema = new mongoose.Schema(
  {
    fromStatus: { type: String, enum: ROOM_STATUSES },
    toStatus: { type: String, enum: ROOM_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, trim: true, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const outOfOrderBlockSchema = new mongoose.Schema(
  {
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ['Active', 'Cancelled'], default: 'Active' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'MaintenanceTicket', default: null },
  },
  { _id: true }
);

const roomSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', required: true },
    roomNumber: { type: String, required: true, trim: true, maxlength: 20 },
    floor: { type: Number, required: true },
    wing: { type: String, trim: true, default: '' },
    status: { type: String, enum: ROOM_STATUSES, default: 'Available' },
    statusHistory: { type: [roomStatusHistorySchema], default: [] },
    outOfOrderBlocks: { type: [outOfOrderBlockSchema], default: [] },
    isAccessible: { type: Boolean, default: false },
    isSmoking: { type: Boolean, default: false },
    features: { type: [String], default: [] },
    connectingRooms: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Room' }],
    doNotDisturb: { type: Boolean, default: false },
    dndUpdatedAt: { type: Date, default: null },
    lastDeepCleanAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

roomSchema.index({ branch: 1, roomNumber: 1 }, { unique: true });
roomSchema.index({ branch: 1, status: 1 });
roomSchema.index({ branch: 1, roomType: 1, status: 1 });
roomSchema.index({ branch: 1, isArchived: 1, floor: 1 });

export const Amenity = mongoose.models.Amenity || mongoose.model('Amenity', amenitySchema);
export const RoomType = mongoose.models.RoomType || mongoose.model('RoomType', roomTypeSchema);
export const Room = mongoose.models.Room || mongoose.model('Room', roomSchema);
