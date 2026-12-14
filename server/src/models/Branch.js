import mongoose from 'mongoose';

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, required: true, trim: true },
    line2: { type: String, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, trim: true },
    postalCode: { type: String, trim: true },
    country: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const branchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 16,
    },
    timezone: { type: String, required: true, default: 'UTC' },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      default: 'USD',
      minlength: 3,
      maxlength: 3,
    },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    address: { type: addressSchema, required: true },
    coordinates: {
      lat: { type: Number, min: -90, max: 90, default: null },
      lng: { type: Number, min: -180, max: 180, default: null },
    },
    starRating: { type: Number, min: 1, max: 5, default: 5 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    gallery: [
      {
        url: { type: String, required: true },
        alt: { type: String, default: '' },
        isPrimary: { type: Boolean, default: false },
      },
    ],
    facilities: [{ type: String, trim: true }],
    checkInTime: { type: String, default: '14:00' },
    checkOutTime: { type: String, default: '12:00' },
    status: { type: String, enum: ['Active', 'Inactive', 'OpeningSoon'], default: 'Active' },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

branchSchema.index({ status: 1, isDeleted: 1 });

export const Branch = mongoose.models.Branch || mongoose.model('Branch', branchSchema);
