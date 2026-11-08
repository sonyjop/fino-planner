import { useEffect, useState } from 'react';
import type { RuleStatus, RuleSummary } from '../../models/RecurringRule';
import { RuleEngineService } from '../../services/RuleEngineService';
import { useMetadataStore } from '../../stores/metadataStore';
import { useUiStore } from '../../stores/uiStore';
import { describeSubCategory } from '../../utils/metadata';
import { formatCurrency } from '../../utils/currency';
import { describeSchedule, formatDate } from '../../utils/rule';
import styles from './RuleRow.module.css';

const STATUS_LABEL: Record<RuleStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  stopped: 'Stopped',
  inactive: 'Inactive',
};

const STATUS_CLASS: Record<RuleStatus, string> = {
  active: styles.statusActive,
  paused: styles.statusPaused,
  stopped: styles.statusStopped,
  inactive: styles.statusInactive,
};

interface RuleRowProps {
  rule: RuleSummary;
}

export default function RuleRow({ rule }: RuleRowProps) {
  const groups = useMetadataStore((s) => s.groups);
  const openSheet = useUiStore((s) => s.openSheet);
  const [execution, setExecution] = useState<{ lastExecutedDate?: string; nextDueDate?: string }>({});
  const { group, latest, status } = rule;

  useEffect(() => {
    RuleEngineService.getExecutionInfo(group.id).then(setExecution);
  }, [group.id, group.revision]);

  return (
    <button className={styles.row} onClick={() => openSheet({ type: 'rule', mode: 'edit', targetId: group.id })}>
      <div className={styles.top}>
        <span className={styles.name}>
          {group.name} <span className={styles.versionBadge}>v{latest.version}</span>
        </span>
        <span className={styles.amount}>{formatCurrency(latest.amount)}</span>
      </div>
      <div className={styles.subtitle}>
        {describeSubCategory(groups, group.subCategoryId)} · {describeSchedule(latest)}
      </div>
      <div className={styles.footer}>
        <span className={`${styles.statusChip} ${STATUS_CLASS[status]}`}>
          <span className={styles.dot} />
          <span className={styles.statusLabel}>{STATUS_LABEL[status]}</span>
        </span>
        <span className={styles.executionInfo}>
          Last: {execution.lastExecutedDate ? formatDate(execution.lastExecutedDate) : 'Never'} · Next:{' '}
          {execution.nextDueDate ? formatDate(execution.nextDueDate) : '—'}
        </span>
      </div>
    </button>
  );
}
