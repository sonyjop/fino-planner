import { format, parseISO, subMonths } from 'date-fns';
import { useEffect, useState, type FormEvent } from 'react';
import BottomSheet from '../../components/BottomSheet';
import Button from '../../components/Button';
import FormField from '../../components/FormField';
import GroupedSelectField from '../../components/GroupedSelectField';
import formFieldStyles from '../../components/FormField.module.css';
import SelectField from '../../components/SelectField';
import ToggleGroup from '../../components/ToggleGroup';
import { earliestStart } from '../../domain/rules';
import type { TransactionType } from '../../models/common';
import type { RuleCadence, RuleSnapshot, RuleStatus, RuleVersion } from '../../models/RecurringRule';
import { RuleConflictError } from '../../repositories/interfaces/RuleRepository';
import { RuleEngineService } from '../../services/RuleEngineService';
import { RuleService, RuleValidationError } from '../../services/RuleService';
import { useMetadataStore } from '../../stores/metadataStore';
import { useRuleStore } from '../../stores/ruleStore';
import { useUiStore } from '../../stores/uiStore';
import { formatCurrency } from '../../utils/currency';
import { todayDateString } from '../../utils/date';
import { describeInstrument, describeSubCategory, leafOptions } from '../../utils/metadata';
import { describeSchedule, formatDate } from '../../utils/rule';
import styles from './RuleFormSheet.module.css';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const STATUS_TEXT: Record<RuleStatus, string> = {
  active: 'Rule is active',
  paused: 'Rule is paused — nothing will be planned',
  stopped: 'Rule is stopped',
  inactive: 'Rule has ended — past its end date',
};

const STATE_TEXT: Record<RuleVersion['state'], string> = {
  latest: 'Latest',
  old: 'Old',
  replaced: 'Replaced — never applied',
};

/** Where a version applied, or that it never did. */
function describeRange(version: RuleVersion): string {
  if (version.state === 'replaced') return 'Replaced — never applied';
  return `${formatDate(version.startDate)} – ${version.endDate ? formatDate(version.endDate) : 'current'}`;
}

function saveError(error: unknown): string {
  return error instanceof RuleValidationError || error instanceof RuleConflictError
    ? error.message
    : 'Couldn’t save — please try again.';
}

export default function RuleFormSheet() {
  const activeSheet = useUiStore((s) => s.activeSheet);
  const closeSheet = useUiStore((s) => s.closeSheet);
  const groups = useMetadataStore((s) => s.groups);
  const rules = useRuleStore((s) => s.rules);
  const create = useRuleStore((s) => s.create);
  const revise = useRuleStore((s) => s.revise);
  const pause = useRuleStore((s) => s.pause);
  const resume = useRuleStore((s) => s.resume);
  const stop = useRuleStore((s) => s.stop);
  const remove = useRuleStore((s) => s.remove);

  const isRuleSheet = activeSheet?.type === 'rule';
  const existing =
    isRuleSheet && activeSheet.mode === 'edit' ? rules.find((r) => r.group.id === activeSheet.targetId) : undefined;

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [subCategoryId, setSubCategoryId] = useState('');
  const [instrumentId, setInstrumentId] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [repeats, setRepeats] = useState<RuleCadence>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [monthOfYear, setMonthOfYear] = useState('1');
  const [startDate, setStartDate] = useState(todayDateString());
  const [neverEnding, setNeverEnding] = useState(true);
  const [endDate, setEndDate] = useState(todayDateString());
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<RuleSnapshot | null>(null);
  const [viewingVersion, setViewingVersion] = useState<RuleVersion | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [execution, setExecution] = useState<{ lastExecutedDate?: string; nextDueDate?: string }>({});

  useEffect(() => {
    setSnapshot(null);
    if (existing) {
      RuleService.get(existing.group.id).then(setSnapshot);
      RuleEngineService.getExecutionInfo(existing.group.id).then(setExecution);
    } else {
      setExecution({});
    }
    setViewingVersion(null);
    setHistoryExpanded(false);
    // Refetch when the sheet targets a different rule, or that rule is saved — not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.group.id, existing?.group.revision]);

  useEffect(() => {
    if (!isRuleSheet) return;
    setMessage(null);
    if (existing) {
      const { group, latest } = existing;
      setName(group.name);
      setSubCategoryId(group.subCategoryId);
      setType(group.type);
      setAmount(String(latest.amount));
      setInstrumentId(latest.instrumentId ?? '');
      setRepeats(latest.repeats);
      setDayOfMonth(String(latest.dayOfMonth));
      setMonthOfYear(String(latest.monthOfYear ?? 1));
      // Keeping the latest version's start date corrects it; a later date starts a new version.
      setStartDate(latest.startDate);
      setNeverEnding(!latest.endDate);
      setEndDate(latest.endDate ?? todayDateString());
    } else {
      setName('');
      setAmount('');
      setSubCategoryId(''); // no default — the entry can't be added until one is picked
      setInstrumentId('');
      setType('expense');
      setRepeats('monthly');
      setDayOfMonth('1');
      setMonthOfYear('1');
      setStartDate(todayDateString());
      setNeverEnding(true);
      setEndDate(todayDateString());
    }
    // Re-seed the form whenever a different sheet target opens — not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRuleSheet, activeSheet && 'targetId' in activeSheet ? activeSheet.targetId : undefined]);

  if (!isRuleSheet) return null;

  const status = existing?.status;
  const isStopped = status === 'stopped';
  const recorded = snapshot?.recordedMonths ?? [];
  const earliest = snapshot ? earliestStart(snapshot) : undefined;
  // History lists the earlier versions, newest first; the form itself is the latest.
  const previousVersions = (snapshot?.versions ?? []).filter((v) => v.state !== 'latest').reverse();

  async function run(action: () => Promise<void>) {
    setMessage(null);
    setSubmitting(true);
    try {
      await action();
      closeSheet();
    } catch (error) {
      setMessage(saveError(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const terms = {
      amount: Number(amount),
      instrumentId: instrumentId || undefined,
      repeats,
      dayOfMonth: Number(dayOfMonth),
      monthOfYear: repeats === 'monthly' ? undefined : Number(monthOfYear),
      endDate: neverEnding ? undefined : endDate,
      startDate,
    };
    if (!existing) {
      await run(() => create({ ...terms, name, type, subCategoryId }));
      return;
    }
    setMessage(null);
    setSubmitting(true);
    try {
      const outcome = await revise(existing.group.id, terms);
      if (outcome.kind === 'saved') closeSheet();
      else setMessage(outcome.kind === 'unchanged' ? 'No changes to save' : outcome.reason);
    } catch (error) {
      setMessage(saveError(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (viewingVersion && existing) {
    return (
      <BottomSheet title={`Version ${viewingVersion.version} — read only`} onClose={closeSheet}>
        <button type="button" className={styles.backLink} onClick={() => setViewingVersion(null)}>
          ← Back to current version
        </button>
        <div className={styles.readOnlyDetail}>
          <div className={styles.readOnlyRow}>
            <span>Name</span>
            <span>{existing.group.name}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Type</span>
            <span>{existing.group.type === 'income' ? 'Income' : 'Expense'}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Sub-category</span>
            <span>{describeSubCategory(groups, existing.group.subCategoryId)}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Paid with</span>
            <span>{describeInstrument(groups, viewingVersion.instrumentId) ?? '—'}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Amount</span>
            <span>{formatCurrency(viewingVersion.amount)}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Schedule</span>
            <span>{describeSchedule(viewingVersion)}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Applied</span>
            <span>{describeRange(viewingVersion)}</span>
          </div>
          <div className={styles.readOnlyRow}>
            <span>Version</span>
            <span>{STATE_TEXT[viewingVersion.state]}</span>
          </div>
        </div>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      title={existing ? `Edit recurring rule · v${existing.latest.version}` : 'Add recurring rule'}
      onClose={closeSheet}
    >
      {existing && status && (
        <div className={styles.statusBanner}>
          <span className={styles.statusText}>{STATUS_TEXT[status]}</span>
          {(status === 'active' || status === 'paused') && (
            <Button
              variant="secondary"
              className={styles.statusActionButton}
              disabled={submitting}
              onClick={() => run(() => (status === 'active' ? pause : resume)(existing.group.id))}
            >
              {status === 'active' ? 'Pause' : 'Resume'}
            </Button>
          )}
        </div>
      )}

      {existing && (
        <p className={styles.executionInfo}>
          Last executed: {execution.lastExecutedDate ? formatDate(execution.lastExecutedDate) : 'Never'} · Next
          due: {execution.nextDueDate ? formatDate(execution.nextDueDate) : '—'}
        </p>
      )}

      <form className={styles.form} onSubmit={handleSubmit}>
        <fieldset className={styles.fields} disabled={isStopped}>
          <FormField label="Rule Name">
            <input
              className={formFieldStyles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Netflix Subscription"
              disabled={Boolean(existing)}
              required
            />
          </FormField>

          <FormField label="Amount">
            <input
              className={formFieldStyles.input}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Enter amount"
              required
            />
          </FormField>

          <FormField label="Sub-category">
            <GroupedSelectField
              value={subCategoryId}
              onChange={setSubCategoryId}
              groups={leafOptions(groups, 'category', existing?.group.subCategoryId)}
              placeholder="Select sub-category"
              required
              disabled={Boolean(existing)}
              aria-label="Sub-category"
            />
          </FormField>

          <FormField label="Paid with (optional)">
            <GroupedSelectField
              value={instrumentId}
              onChange={setInstrumentId}
              groups={leafOptions(groups, 'paymentMode', existing?.latest.instrumentId)}
              placeholder="None"
              aria-label="Paid with"
            />
          </FormField>

          <FormField label="Type">
            <ToggleGroup
              options={[
                { value: 'income', label: 'Income' },
                { value: 'expense', label: 'Expense' },
              ]}
              value={type}
              onChange={setType}
              disabled={Boolean(existing)}
            />
          </FormField>

          {existing && <p className={styles.hint}>Name, sub-category and type can't be changed. Add a new rule instead.</p>}

          <div className={styles.row}>
            <FormField label="Repeats">
              <SelectField value={repeats} onChange={(e) => setRepeats(e.target.value as RuleCadence)}>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </SelectField>
            </FormField>
            <FormField label="Day of Month">
              <input
                className={formFieldStyles.input}
                type="number"
                min="1"
                max="31"
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                required
              />
            </FormField>
          </div>

          {repeats === 'quarterly' && (
            <FormField label="Start Month (fires every 3rd month from here)">
              <SelectField value={monthOfYear} onChange={(e) => setMonthOfYear(e.target.value)}>
                {MONTHS.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </SelectField>
            </FormField>
          )}

          {repeats === 'yearly' && (
            <FormField label="Month">
              <SelectField value={monthOfYear} onChange={(e) => setMonthOfYear(e.target.value)}>
                {MONTHS.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </SelectField>
            </FormField>
          )}

          <FormField label="Start Date">
            <input
              className={formFieldStyles.input}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
          </FormField>
          {existing && !isStopped && (
            <p className={styles.hint}>
              Keep the start date to correct version {existing.latest.version}, or pick a later date to start version{' '}
              {existing.latest.version + 1}. Recorded months keep their terms.
            </p>
          )}
          {existing && !isStopped && earliest && (
            <p className={styles.hint}>
              Earliest start date: {formatDate(earliest)} — {format(subMonths(parseISO(earliest), 1), 'MMMM yyyy')} is
              already recorded.
            </p>
          )}

          <FormField label="Duration">
            <ToggleGroup
              options={[
                { value: 'never', label: 'Never ending' },
                { value: 'ends', label: 'Has an end date' },
              ]}
              value={neverEnding ? 'never' : 'ends'}
              onChange={(v) => setNeverEnding(v === 'never')}
            />
          </FormField>

          {!neverEnding && (
            <FormField label="End Date">
              <input
                className={formFieldStyles.input}
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </FormField>
          )}
        </fieldset>

        {message && <p className={styles.error}>{message}</p>}

        {!isStopped && (
          <Button type="submit" disabled={submitting || !subCategoryId}>
            {existing ? 'Save rule' : 'Add rule'}
          </Button>
        )}

        {existing && (
          <>
            {!isStopped && (
              <Button type="button" variant="secondary" onClick={() => run(() => stop(existing.group.id))} disabled={submitting}>
                Stop rule
              </Button>
            )}
            {snapshot && recorded.length === 0 && (
              <Button
                type="button"
                variant="destructive"
                onClick={() => (confirmingDelete ? run(() => remove(existing.group.id)) : setConfirmingDelete(true))}
                disabled={submitting}
              >
                {confirmingDelete ? 'Delete permanently' : 'Delete rule'}
              </Button>
            )}
            {snapshot && recorded.length > 0 && (
              <p className={styles.hint}>This rule has recorded months, so it can't be deleted. Stop it instead.</p>
            )}
          </>
        )}
      </form>

      {existing && previousVersions.length > 0 && (
        <div className={styles.history}>
          <button
            type="button"
            className={styles.historyToggle}
            onClick={() => setHistoryExpanded((expanded) => !expanded)}
          >
            <span>{historyExpanded ? '▾' : '▸'}</span>
            <span>
              {previousVersions.length} previous version{previousVersions.length > 1 ? 's' : ''}
            </span>
          </button>
          {historyExpanded && (
            <div className={styles.historyList}>
              {previousVersions.map((version) => (
                <button
                  key={version.id}
                  type="button"
                  className={styles.historyRow}
                  onClick={() => setViewingVersion(version)}
                >
                  <span>
                    v{version.version} · {formatCurrency(version.amount)}
                  </span>
                  <span>{describeRange(version)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
