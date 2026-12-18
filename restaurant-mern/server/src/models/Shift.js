import mongoose from 'mongoose';

export const SHIFT_STATUSES = ['scheduled', 'present', 'absent', 'leave'];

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
    startAt: {
      type: Date,
      required: true,
    },
    endAt: {
      type: Date,
      required: true,
    },
    zone: {
      type: String,
      trim: true,
      default: 'Main Hall',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: SHIFT_STATUSES,
      default: 'scheduled',
    },
    checkIn: {
      type: Date,
      default: null,
    },
    checkOut: {
      type: Date,
      default: null,
    },
    lateMinutes: {
      type: Number,
      min: 0,
      default: 0,
    },
    workedMinutes: {
      type: Number,
      min: 0,
      default: 0,
    },
    autoClosed: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

shiftSchema.index({ staff: 1, startAt: 1 });
shiftSchema.index({ startAt: 1 });

const Shift = mongoose.model('Shift', shiftSchema);

export default Shift;
