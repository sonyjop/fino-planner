import { useAnnualSummaryStore } from './annualSummaryStore';
import { useMetadataStore } from './metadataStore';
import { useRuleStore } from './ruleStore';
import { useTransactionStore } from './transactionStore';

/** Reads everything on screen again, after the data was changed behind the stores' backs (an import, a pull). */
export async function refreshAllStores(): Promise<void> {
  const { year, month } = useTransactionStore.getState();
  await Promise.all([
    useMetadataStore.getState().load(),
    useRuleStore.getState().load(),
    useTransactionStore.getState().loadMonth(year, month),
    useAnnualSummaryStore.getState().load(useAnnualSummaryStore.getState().fyStartYear),
  ]);
}
