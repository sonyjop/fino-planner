import { useMemo, useState } from 'react';
import Icon from '../../components/Icon';
import ScrollableList from '../../components/ScrollableList';
import type { Transaction } from '../../models/Transaction';
import { useMetadataStore } from '../../stores/metadataStore';
import { useUiStore, type CashflowList } from '../../stores/uiStore';
import { matchesSearch, transactionSearchText } from '../../utils/transactionSearch';
import TransactionRow from './TransactionRow';
import styles from './TransactionTabs.module.css';

type Order = 'asc' | 'desc';

interface TransactionTabsProps {
  upcoming: Transaction[];
  completed: Transaction[];
}

const LISTS: { key: CashflowList; title: 'Upcoming' | 'Completed'; empty: string }[] = [
  { key: 'upcoming', title: 'Upcoming', empty: 'Nothing planned yet this month.' },
  { key: 'completed', title: 'Completed', empty: 'Nothing completed yet this month.' },
];

/** Upcoming soonest first, Completed latest first, until the person flips a tab. */
const DEFAULT_ORDER: Record<CashflowList, Order> = { upcoming: 'asc', completed: 'desc' };

/**
 * Cashflow's two lists as tabs: one list gets the whole height. Each tab counts its rows (the
 * whole month, whatever is searched) and keeps its own search and date order.
 */
export default function TransactionTabs({ upcoming, completed }: TransactionTabsProps) {
  const groups = useMetadataStore((s) => s.groups);
  const open = useUiStore((s) => s.cashflowList);
  const setOpen = useUiStore((s) => s.setCashflowList);
  const [queries, setQueries] = useState<Record<CashflowList, string>>({ upcoming: '', completed: '' });
  const [orders, setOrders] = useState<Record<CashflowList, Order>>(DEFAULT_ORDER);

  const all = { upcoming, completed };
  const current = LISTS.find((list) => list.key === open)!;
  const query = queries[open];
  const order = orders[open];

  const shown = useMemo(() => {
    const rows = all[open].filter((tx) => matchesSearch(transactionSearchText(groups, tx), query));
    const sign = order === 'asc' ? 1 : -1;
    return rows.sort((a, b) => sign * a.date.localeCompare(b.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `all` is rebuilt every render from the two props
  }, [upcoming, completed, open, groups, query, order]);

  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Transactions">
        {LISTS.map(({ key, title }) => (
          <button
            key={key}
            role="tab"
            id={`cashflow-tab-${key}`}
            aria-selected={open === key}
            aria-controls="cashflow-panel"
            className={open === key ? `${styles.tab} ${styles.tabOpen}` : styles.tab}
            onClick={() => setOpen(key)}
          >
            {title} <span className={styles.count}>{all[key].length}</span>
          </button>
        ))}
      </div>

      <div className={styles.toolbar}>
        {/* 16px text: anything smaller makes iOS Safari zoom the page when the box is focused. */}
        <input
          type="search"
          className={styles.search}
          value={query}
          onChange={(e) => setQueries((q) => ({ ...q, [open]: e.target.value }))}
          placeholder="Search"
          aria-label={`Search ${current.title}`}
          autoComplete="off"
          enterKeyHint="search"
        />
        <button
          type="button"
          className={styles.sort}
          onClick={() => setOrders((o) => ({ ...o, [open]: o[open] === 'asc' ? 'desc' : 'asc' }))}
        >
          <Icon name="sort" size={16} />
          {order === 'asc' ? 'Oldest first' : 'Newest first'}
        </button>
      </div>

      <div role="tabpanel" id="cashflow-panel" aria-labelledby={`cashflow-tab-${open}`} className={styles.panel}>
        {shown.length === 0 ? (
          <p className={styles.empty}>{query.trim() !== '' && all[open].length > 0 ? 'No matches.' : current.empty}</p>
        ) : (
          <ScrollableList fill>
            {shown.map((tx) => (
              <TransactionRow key={tx.id} transaction={tx} />
            ))}
          </ScrollableList>
        )}
      </div>
    </>
  );
}
