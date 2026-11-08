import type { RuleStatus } from '../../models/RecurringRule';
import styles from './RuleStatusFilterChips.module.css';

/** One chip per rule status (architecture.md §2.4 G1), plus All. */
export type StatusFilter = 'all' | RuleStatus;

interface RuleStatusFilterChipsProps {
  value: StatusFilter;
  onChange: (value: StatusFilter) => void;
  counts: Record<StatusFilter, number>;
}

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'stopped', label: 'Stopped' },
  { id: 'inactive', label: 'Inactive' },
];

export default function RuleStatusFilterChips({ value, onChange, counts }: RuleStatusFilterChipsProps) {
  return (
    <div className={styles.chips}>
      {FILTERS.map((filter) => (
        <button
          key={filter.id}
          className={value === filter.id ? styles.chipActive : styles.chip}
          onClick={() => onChange(filter.id)}
        >
          {filter.label} {counts[filter.id]}
        </button>
      ))}
    </div>
  );
}
