import mongoose from 'mongoose';

export const PAYMENT_METHODS = ['cash', 'card', 'upi', 'other'];
export const PAYMENT_STATUSES = ['pending', 'paid', 'refunded', 'failed'];

const billItemSnapshotSchema = new mongoose.Schema(
  {
    menuItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      default: null,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['food', 'beverage'],
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    lineTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const billSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true,
    },
    billNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    tableNumber: {
      type: String,
      trim: true,
      default: '',
    },
    partySize: {
      type: Number,
      min: 1,
      default: 1,
    },
    items: {
      type: [billItemSnapshotSchema],
      default: [],
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    taxableFood: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    taxableBeverage: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    foodTax: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    beverageTax: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    serviceCharge: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    discount: {
      type: Number,
      min: 0,
      default: 0,
    },
    discountPercent: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    discountReason: {
      type: String,
      trim: true,
      default: '',
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: 'card',
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'pending',
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

billSchema.index({ paidAt: -1 });

const Bill = mongoose.model('Bill', billSchema);

export default Bill;
