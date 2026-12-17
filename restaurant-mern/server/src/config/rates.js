export const TAX_AND_CHARGE_RATES = {
  FOOD_TAX_RATE: 0.05,
  BEVERAGE_TAX_RATE: 0.18,
  SERVICE_CHARGE_RATE: 0.1,
};

/**
 * Calculates bill monetary totals rounded to 2 decimal places.
 */
export function calculateBillTotals({
  foodSubtotal = 0,
  beverageSubtotal = 0,
  discount = 0,
}) {
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  const subtotal = round2(foodSubtotal + beverageSubtotal);
  const foodTax = round2(foodSubtotal * TAX_AND_CHARGE_RATES.FOOD_TAX_RATE);
  const beverageTax = round2(beverageSubtotal * TAX_AND_CHARGE_RATES.BEVERAGE_TAX_RATE);
  const serviceCharge = round2(subtotal * TAX_AND_CHARGE_RATES.SERVICE_CHARGE_RATE);
  const safeDiscount = round2(Math.max(0, discount));
  const total = round2(Math.max(0, subtotal + foodTax + beverageTax + serviceCharge - safeDiscount));

  return {
    subtotal,
    foodTax,
    beverageTax,
    serviceCharge,
    discount: safeDiscount,
    total,
  };
}

export default TAX_AND_CHARGE_RATES;
