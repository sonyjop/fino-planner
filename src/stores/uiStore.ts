import { create } from 'zustand';

export type AppTab = 'cashflow' | 'rules' | 'masterData' | 'annualSummary' | 'settings';
export type CashflowList = 'upcoming' | 'completed';
export type SheetType = 'transaction' | 'rule' | 'category' | 'instrument';
export type SheetMode = 'create' | 'edit';

export interface ActiveSheet {
  type: SheetType;
  mode: SheetMode;
  targetId?: string;
  /** Create-mode parent, e.g. the payment mode a new instrument goes under. */
  parentId?: string;
}

interface UiState {
  activeTab: AppTab;
  activeSheet: ActiveSheet | null;
  /** Which Cashflow list is open; it survives month changes and visits to other screens. */
  cashflowList: CashflowList;
  /** A passing message over the screen, e.g. “Updated from another device”. */
  notice: string | null;
  setNotice: (text: string | null) => void;
  setCashflowList: (list: CashflowList) => void;
  setActiveTab: (tab: AppTab) => void;
  openSheet: (sheet: ActiveSheet) => void;
  closeSheet: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeTab: 'cashflow',
  activeSheet: null,
  cashflowList: 'upcoming',
  notice: null,
  setNotice: (text) => set({ notice: text }),
  setCashflowList: (list) => set({ cashflowList: list }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  openSheet: (sheet) => set({ activeSheet: sheet }),
  closeSheet: () => set({ activeSheet: null }),
}));
