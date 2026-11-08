import { create } from 'zustand';
import type { Transaction } from '../models/Transaction';
import { OccurrenceService, type CompleteOccurrenceInput } from '../services/OccurrenceService';
import {
  TransactionService,
  type CreateTransactionInput,
  type UpdateTransactionInput,
} from '../services/TransactionService';

interface TransactionState {
  year: number;
  month: number; // 1-based
  transactions: Transaction[];
  loading: boolean;
  loadMonth: (year: number, month: number) => Promise<void>;
  create: (input: CreateTransactionInput) => Promise<void>;
  update: (id: string, changes: UpdateTransactionInput) => Promise<void>;
  /** Completes a computed rule occurrence — the only way one becomes a stored row. */
  complete: (occurrence: Transaction, input: CompleteOccurrenceInput) => Promise<void>;
  /** "Skip this month" on a computed rule occurrence. */
  skip: (occurrence: Transaction) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const now = new Date();

export const useTransactionStore = create<TransactionState>((set, get) => ({
  year: now.getFullYear(),
  month: now.getMonth() + 1,
  transactions: [],
  loading: false,

  loadMonth: async (year, month) => {
    set({ loading: true, year, month });
    const transactions = await TransactionService.getForMonth(year, month);
    set({ transactions, loading: false });
  },

  create: async (input) => {
    await TransactionService.create(input);
    await get().loadMonth(get().year, get().month);
  },

  update: async (id, changes) => {
    await TransactionService.update(id, changes);
    await get().loadMonth(get().year, get().month);
  },

  complete: async (occurrence, input) => {
    await OccurrenceService.complete(occurrence, input);
    await get().loadMonth(get().year, get().month);
  },

  skip: async (occurrence) => {
    await OccurrenceService.skip(occurrence);
    await get().loadMonth(get().year, get().month);
  },

  remove: async (id) => {
    await TransactionService.delete(id);
    await get().loadMonth(get().year, get().month);
  },
}));
