import type { ReactNode } from 'react';
import styles from './ScrollableList.module.css';

interface ScrollableListProps {
  children: ReactNode;
  /** Take the height the parent gives it, instead of the fixed cap — Cashflow's two lists share the screen. */
  fill?: boolean;
}

/** Independently scrolling container — architecture.md §4. */
export default function ScrollableList({ children, fill = false }: ScrollableListProps) {
  return <div className={fill ? `${styles.list} ${styles.fill}` : styles.list}>{children}</div>;
}
