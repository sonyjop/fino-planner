import { useEffect } from 'react';
import Icon from '../../components/Icon';
import SummaryCard from '../../components/SummaryCard';
import { summarizeTransactions } from '../../services/BalanceService';
import { useTransactionStore } from '../../stores/transactionStore';
import { useUiStore } from '../../stores/uiStore';
import styles from './CashflowScreen.module.css';
import MonthSelector from './MonthSelector';
import NetThisMonthCard from './NetThisMonthCard';
import TransactionSection from './TransactionSection';

export default function CashflowScreen() {
  const transactions = useTransactionStore((s) => s.transactions);
  const loading = useTransactionStore((s) => s.loading);
  const loadMonth = useTransactionStore((s) => s.loadMonth);
  const openSheet = useUiStore((s) => s.openSheet);

  useEffect(() => {
    // Refresh whichever month was already selected (persists across tab switches, since this
    // screen unmounts/remounts every time you leave and return to the Cashflow tab) — not the
    // real current month. Re-running materialization here also picks up rule edits made while
    // you were on a different tab. The store's own initial state already defaults to "now" for
    // a genuinely first-ever load, so nothing special is needed for that case.
    const { year, month } = useTransactionStore.getState();
    loadMonth(year, month);
  }, [loadMonth]);

  const summary = summarizeTransactions(transactions);
  const upcoming = transactions
    .filter((tx) => tx.statusKind === 'planned')
    .sort((a, b) => a.date.localeCompare(b.date));
  const completed = transactions
    .filter((tx) => tx.statusKind === 'actual' || tx.statusKind === 'skipped')
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    // aria-busy: the previous month's list stays on screen until the new one has loaded.
    <div className={styles.screen} aria-busy={loading}>
      {/* The screen's name stays for screen readers and tests; it takes no room. */}
      <h1 className={styles.visuallyHidden}>Cashflow</h1>

      <div className={styles.summary}>
        <MonthSelector />
        <div className={styles.summaryRow}>
          <SummaryCard
            title="Income"
            tone="income"
            actual={summary.income.committed}
            planned={summary.income.planned}
          />
          <SummaryCard
            title="Expenses"
            tone="expense"
            actual={summary.expenses.committed}
            planned={summary.expenses.planned}
          />
          <NetThisMonthCard amount={summary.netThisMonth} />
        </div>
      </div>

      <TransactionSection title="Upcoming" transactions={upcoming} emptyMessage="Nothing planned yet this month." />
      <TransactionSection title="Completed" transactions={completed} emptyMessage="Nothing completed yet this month." />

      <button
        className={styles.fab}
        onClick={() => openSheet({ type: 'transaction', mode: 'create' })}
        aria-label="Add transaction"
      >
        <Icon name="plus" size={24} />
      </button>
    </div>
  );
}
