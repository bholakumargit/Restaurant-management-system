import mongoose from 'mongoose';

export const SHIFT_STATUSES = ['scheduled', 'active', 'completed', 'missed', 'cancelled'];

const shiftSchema = new mongoose.Schema(
  {
    staff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    date: {
      type: Date,
      required: true,
    },
    startTime: {
      type: String,
      required: true,
      trim: true,
    },
    endTime: {
      type: String,
      required: true,
      trim: true,
    },
    zone: {
      type: String,
      trim: true,
      default: 'Main Hall',
    },
    checkIn: {
      type: Date,
      default: null,
    },
    checkOut: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: SHIFT_STATUSES,
      default: 'scheduled',
    },
  },
  {
    timestamps: true,
  }
);

const Shift = mongoose.model('Shift', shiftSchema);

export default Shift;
