const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrExact = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function money(value) {
  const num = Number(value) || 0;
  return inrWhole.format(num);
}

export function moneyExact(value) {
  const num = Number(value) || 0;
  return inrExact.format(num);
}
