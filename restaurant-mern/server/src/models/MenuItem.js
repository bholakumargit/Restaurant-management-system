import mongoose from 'mongoose';

export const MENU_CATEGORIES = ['food', 'beverage'];

function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const menuItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: MENU_CATEGORIES,
      required: true,
    },
    subCategory: {
      type: String,
      trim: true,
      default: '',
    },
    basePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    isSeasonal: {
      type: Boolean,
      default: false,
    },
    seasonalPrice: {
      type: Number,
      min: 0,
      default: null,
    },
    seasonStart: {
      type: Date,
      default: null,
    },
    seasonEnd: {
      type: Date,
      default: null,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    unavailableReason: {
      type: String,
      trim: true,
      default: '',
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    preparedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    prepTimeMins: {
      type: Number,
      min: 0,
      default: 15,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

menuItemSchema.index({ category: 1, subCategory: 1, isArchived: 1 });

menuItemSchema.pre('validate', function () {
  if (!this.isSeasonal) return;

  const hasSeasonalPrice =
    this.seasonalPrice !== null &&
    this.seasonalPrice !== undefined &&
    !Number.isNaN(Number(this.seasonalPrice));

  if (!hasSeasonalPrice) {
    this.invalidate('seasonalPrice', 'Seasonal price is required when isSeasonal is true');
  } else if (
    this.basePrice !== null &&
    this.basePrice !== undefined &&
    this.seasonalPrice >= this.basePrice
  ) {
    this.invalidate('seasonalPrice', 'Seasonal price must be lower than basePrice');
  }

  const hasStart = isValidDate(this.seasonStart);
  const hasEnd = isValidDate(this.seasonEnd);

  if (!hasStart) {
    this.invalidate('seasonStart', 'Season start date is required when isSeasonal is true');
  }
  if (!hasEnd) {
    this.invalidate('seasonEnd', 'Season end date is required when isSeasonal is true');
  }
  if (hasStart && hasEnd && this.seasonEnd <= this.seasonStart) {
    this.invalidate('seasonEnd', 'Season end date must be after season start date');
  }
});

menuItemSchema.virtual('isInSeason').get(function () {
  if (!this.isSeasonal || !isValidDate(this.seasonStart) || !isValidDate(this.seasonEnd)) {
    return false;
  }
  const now = new Date();
  return now >= this.seasonStart && now <= this.seasonEnd;
});

menuItemSchema.virtual('currentPrice').get(function () {
  if (this.isInSeason && this.seasonalPrice !== null && this.seasonalPrice !== undefined) {
    return this.seasonalPrice;
  }
  return this.basePrice;
});

menuItemSchema.virtual('savings').get(function () {
  if (
    this.isInSeason &&
    this.seasonalPrice !== null &&
    this.seasonalPrice !== undefined &&
    this.basePrice > this.seasonalPrice
  ) {
    return round2(this.basePrice - this.seasonalPrice);
  }
  return 0;
});

const MenuItem = mongoose.model('MenuItem', menuItemSchema);

export default MenuItem;
