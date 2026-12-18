import { TAX_AND_CHARGE_RATES } from '../config/rates.js';

function toPaise(amount) {
  return Math.round((Number(amount) || 0) * 100);
}

function fromPaise(paise) {
  return paise / 100;
}

/**
 * Calculates bill breakdown in integer paise.
 * - Skips cancelled items
 * - Applies discount proportionally before tax across food and beverage
 * - Applies food tax (5%), beverage tax (18%), and service charge (10% on discounted subtotal)
 */
export function calculateBill(items = [], { discountPercent = 0, discountAmount = 0 } = {}) {
  let foodSubtotalPaise = 0;
  let beverageSubtotalPaise = 0;
  const snapshotItems = [];

  for (const item of items) {
    if (!item || item.status === 'cancelled') continue;

    const unitPricePaise = Math.max(0, toPaise(item.price));
    const quantity = Math.max(1, Math.trunc(Number(item.quantity) || 1));
    const lineTotalPaise = unitPricePaise * quantity;

    if (item.category === 'beverage') {
      beverageSubtotalPaise += lineTotalPaise;
    } else {
      foodSubtotalPaise += lineTotalPaise;
    }

    snapshotItems.push({
      menuItem: item.menuItem || null,
      name: item.name,
      category: item.category,
      price: fromPaise(unitPricePaise),
      quantity,
      lineTotal: fromPaise(lineTotalPaise),
    });
  }

  const rawSubtotalPaise = foodSubtotalPaise + beverageSubtotalPaise;

  const pct = Number(discountPercent) || 0;
  const amt = Number(discountAmount) || 0;

  let discountPaise = 0;
  let effectiveDiscountPercent = 0;

  if (pct > 0) {
    const clampedPct = Math.min(100, Math.max(0, pct));
    discountPaise = Math.round((rawSubtotalPaise * clampedPct) / 100);
    effectiveDiscountPercent = clampedPct;
  } else if (amt > 0) {
    discountPaise = Math.min(rawSubtotalPaise, Math.max(0, toPaise(amt)));
    effectiveDiscountPercent =
      rawSubtotalPaise > 0
        ? Math.round(((discountPaise / rawSubtotalPaise) * 100 + Number.EPSILON) * 100) / 100
        : 0;
  }

  let foodDiscountPaise = 0;
  let beverageDiscountPaise = 0;

  if (rawSubtotalPaise > 0 && discountPaise > 0) {
    foodDiscountPaise = Math.round((discountPaise * foodSubtotalPaise) / rawSubtotalPaise);
    beverageDiscountPaise = discountPaise - foodDiscountPaise;
  }

  const taxableFoodPaise = Math.max(0, foodSubtotalPaise - foodDiscountPaise);
  const taxableBeveragePaise = Math.max(0, beverageSubtotalPaise - beverageDiscountPaise);
  const discountedSubtotalPaise = taxableFoodPaise + taxableBeveragePaise;

  const foodTaxPaise = Math.round(taxableFoodPaise * TAX_AND_CHARGE_RATES.FOOD_TAX_RATE);
  const beverageTaxPaise = Math.round(
    taxableBeveragePaise * TAX_AND_CHARGE_RATES.BEVERAGE_TAX_RATE
  );
  const serviceChargePaise = Math.round(
    discountedSubtotalPaise * TAX_AND_CHARGE_RATES.SERVICE_CHARGE_RATE
  );

  const totalPaise =
    discountedSubtotalPaise + foodTaxPaise + beverageTaxPaise + serviceChargePaise;

  return {
    items: snapshotItems,
    subtotal: fromPaise(rawSubtotalPaise),
    taxableFood: fromPaise(taxableFoodPaise),
    taxableBeverage: fromPaise(taxableBeveragePaise),
    discountedSubtotal: fromPaise(discountedSubtotalPaise),
    foodTax: fromPaise(foodTaxPaise),
    beverageTax: fromPaise(beverageTaxPaise),
    serviceCharge: fromPaise(serviceChargePaise),
    discount: fromPaise(discountPaise),
    discountPercent: effectiveDiscountPercent,
    total: fromPaise(totalPaise),
  };
}

export default calculateBill;
