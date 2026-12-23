import type { PaymentLine } from '../models/Transaction';
import { roundMoney } from '../utils/currency';

/**
 * How a completed transaction was paid (architecture.md §2.3): one or more lines, each an
 * instrument and an amount. The actual amount is their total. Pure — no storage, no UI.
 */

/** A refusal the user should see, worded for the screen. */
export class PaymentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentValidationError';
  }
}

/** The form's empty instrument means none. */
export function normalizePayments(lines: PaymentLine[]): PaymentLine[] {
  return lines.map(({ instrumentId, amount }) => (instrumentId ? { instrumentId, amount } : { amount }));
}

export function paymentsTotal(lines: PaymentLine[]): number {
  return lines.reduce((total, line) => roundMoney(total + line.amount), 0);
}

/** Why these lines can't be saved, or undefined when they can. */
export function paymentProblem(lines: PaymentLine[]): string | undefined {
  if (lines.length === 0) return 'Add at least one payment.';
  if (lines.some((line) => !Number.isFinite(line.amount) || line.amount <= 0)) return 'Each payment needs an amount above ₹0.';
  const instruments = lines.flatMap((line) => (line.instrumentId ? [line.instrumentId] : []));
  if (new Set(instruments).size !== instruments.length) return 'Each instrument can pay only once.';
  if (lines.length - instruments.length > 1) return 'Only one payment can be left without an instrument.';
  return undefined;
}

/** Normalized, validated lines — throws PaymentValidationError for lines that can't be saved. */
export function checkedPayments(lines: PaymentLine[]): PaymentLine[] {
  const normalized = normalizePayments(lines);
  const problem = paymentProblem(normalized);
  if (problem) throw new PaymentValidationError(problem);
  return normalized;
}
