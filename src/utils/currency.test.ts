import { describe, expect, it } from 'vitest';
import { formatCurrency, roundMoney } from './currency';

describe('formatCurrency', () => {
  it('formats with Indian digit grouping and no decimals', () => {
    expect(formatCurrency(120000)).toBe('₹1,20,000');
    expect(formatCurrency(66250)).toBe('₹66,250');
    expect(formatCurrency(0)).toBe('₹0');
  });

  it('shows paise only when there are some', () => {
    expect(formatCurrency(1500)).toBe('₹1,500');
    expect(formatCurrency(1500.5)).toBe('₹1,500.50');
    expect(formatCurrency(100.1)).toBe('₹100.10');
    expect(formatCurrency(-24000.75)).toBe('-₹24,000.75');
  });

  it('does not show floating-point noise', () => {
    expect(formatCurrency(100.1 + 200.2)).toBe('₹300.30');
    expect(formatCurrency(0.1 + 0.2)).toBe('₹0.30');
  });
});

describe('roundMoney', () => {
  it('rounds to the paisa', () => {
    expect(roundMoney(100.1 + 200.2)).toBe(300.3);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(24000)).toBe(24000);
  });
});
