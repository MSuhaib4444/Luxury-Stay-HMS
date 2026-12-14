import mongoose from 'mongoose';

const roomAllocationSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', required: true },
    date: { type: Date, required: true },
    totalSellable: { type: Number, required: true, min: 0 },
    held: { type: Number, required: true, default: 0, min: 0 },
    booked: { type: Number, required: true, default: 0, min: 0 },
    outOfOrder: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true }
);

roomAllocationSchema.index({ branch: 1, roomType: 1, date: 1 }, { unique: true });
roomAllocationSchema.index({ branch: 1, date: 1 });

roomAllocationSchema.statics.reserveNight = function reserveNight({
  branch,
  roomType,
  date,
  quantity = 1,
  field = 'booked',
  session = null,
}) {
  return this.findOneAndUpdate(
    {
      branch,
      roomType,
      date,
      $expr: {
        $lte: [{ $add: ['$held', '$booked', '$outOfOrder', quantity] }, '$totalSellable'],
      },
    },
    { $inc: { [field]: quantity } },
    { session, new: true }
  );
};

const inventoryHoldSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', required: true },
    dates: [{ type: Date, required: true }],
    quantity: { type: Number, required: true, min: 1 },
    sessionToken: { type: String, required: true, trim: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
    status: {
      type: String,
      enum: ['Active', 'Converted', 'Expired', 'Released'],
      default: 'Active',
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

inventoryHoldSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
inventoryHoldSchema.index({ status: 1, expiresAt: 1 });
inventoryHoldSchema.index({ branch: 1, roomType: 1, status: 1 });

export const RoomAllocation =
  mongoose.models.RoomAllocation || mongoose.model('RoomAllocation', roomAllocationSchema);
export const InventoryHold =
  mongoose.models.InventoryHold || mongoose.model('InventoryHold', inventoryHoldSchema);
