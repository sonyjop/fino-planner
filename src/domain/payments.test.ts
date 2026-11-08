import { describe, expect, it } from 'vitest';
import { normalizePayments, paymentProblem, paymentsTotal } from './payments';

describe('payment lines', () => {
  it('the actual amount is the total of the lines, and may differ from the plan', () => {
    expect(paymentsTotal([{ instrumentId: 'hdfc', amount: 2000 }, { instrumentId: 'gpay', amount: 1200 }])).toBe(3200);
    expect(paymentsTotal([])).toBe(0);
  });

  it.each([0, -5, Number.NaN])('refuses a line of %s', (amount) => {
    expect(paymentProblem([{ instrumentId: 'hdfc', amount }])).toBe('Each payment needs an amount above ₹0.');
  });

  it('refuses the same instrument twice', () => {
    expect(paymentProblem([{ instrumentId: 'hdfc', amount: 1 }, { instrumentId: 'hdfc', amount: 2 }])).toBe(
      'Each instrument can pay only once.',
    );
  });

  it('allows one line without an instrument, but not two', () => {
    expect(paymentProblem([{ amount: 300 }])).toBeUndefined();
    expect(paymentProblem([{ amount: 300 }, { instrumentId: 'gpay', amount: 50 }])).toBeUndefined();
    expect(paymentProblem([{ amount: 300 }, { amount: 50 }])).toBe('Only one payment can be left without an instrument.');
  });

  it('needs at least one line', () => {
    expect(paymentProblem([])).toBe('Add at least one payment.');
  });

  it('treats the form’s empty instrument as none', () => {
    expect(normalizePayments([{ instrumentId: '', amount: 300 }])).toEqual([{ amount: 300 }]);
    expect(normalizePayments([{ instrumentId: 'hdfc', amount: 300 }])).toEqual([{ instrumentId: 'hdfc', amount: 300 }]);
  });
});
