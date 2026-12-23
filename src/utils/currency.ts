const wholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const paiseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Money is kept to the paisa: adding 100.10 and 200.20 must give 300.30, not 300.3000000000004. */
export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/** Whole rupees show without decimals (₹1,500); anything with paise shows both digits (₹1,500.50). */
export function formatCurrency(amount: number): string {
  const rounded = roundMoney(amount);
  return (Number.isInteger(rounded) ? wholeFormatter : paiseFormatter).format(rounded);
}

const compactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Short form for tight table cells on a phone, e.g. ₹1.2L. */
export function formatCompactCurrency(amount: number): string {
  return compactFormatter.format(amount);
}
