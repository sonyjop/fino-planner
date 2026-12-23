import { useMemo, useState } from 'react';
import ScrollableList from '../../components/ScrollableList';
import type { Transaction } from '../../models/Transaction';
import { useMetadataStore } from '../../stores/metadataStore';
import { matchesSearch, transactionSearchText } from '../../utils/transactionSearch';
import styles from './TransactionSection.module.css';
import TransactionRow from './TransactionRow';

interface TransactionSectionProps {
  title: 'Upcoming' | 'Completed';
  transactions: Transaction[];
  emptyMessage: string;
}

/** One of Cashflow's two lists, with a search box that narrows this list only. */
export default function TransactionSection({ title, transactions, emptyMessage }: TransactionSectionProps) {
  const groups = useMetadataStore((s) => s.groups);
  const [query, setQuery] = useState('');

  const shown = useMemo(
    () => transactions.filter((tx) => matchesSearch(transactionSearchText(groups, tx), query)),
    [transactions, groups, query],
  );
  const searching = query.trim() !== '';

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        {/* 16px text: anything smaller makes iOS Safari zoom the page when the box is focused. */}
        <input
          type="search"
          className={styles.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          aria-label={`Search ${title}`}
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>
      {shown.length === 0 ? (
        <p className={styles.empty}>{searching && transactions.length > 0 ? 'No matches.' : emptyMessage}</p>
      ) : (
        <ScrollableList fill>
          {shown.map((tx) => (
            <TransactionRow key={tx.id} transaction={tx} />
          ))}
        </ScrollableList>
      )}
    </section>
  );
}
