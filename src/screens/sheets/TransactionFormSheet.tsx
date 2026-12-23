import { useEffect, useState, type FormEvent } from 'react';
import BottomSheet from '../../components/BottomSheet';
import Button from '../../components/Button';
import FormField from '../../components/FormField';
import GroupedSelectField from '../../components/GroupedSelectField';
import formFieldStyles from '../../components/FormField.module.css';
import ToggleGroup from '../../components/ToggleGroup';
import { PaymentValidationError } from '../../domain/payments';
import { RuleValidationError } from '../../domain/rules';
import type { TransactionType } from '../../models/common';
import type { Transaction, TransactionStatusKind } from '../../models/Transaction';
import { RuleService } from '../../services/RuleService';
import { useMetadataStore } from '../../stores/metadataStore';
import { useTransactionStore } from '../../stores/transactionStore';
import { useUiStore } from '../../stores/uiStore';
import { formatCurrency, roundMoney } from '../../utils/currency';
import { todayDateString } from '../../utils/date';
import { leafOptions } from '../../utils/metadata';
import styles from './TransactionFormSheet.module.css';

/** One payment line as the form holds it: '' = no instrument / not typed yet. */
interface LineState {
  instrumentId: string;
  amount: string;
}

/** A completed transaction's payments, as editable lines (architecture.md §2.3). */
function linesOf(tx: Transaction): LineState[] {
  if (tx.statusKind !== 'actual') return [];
  if (tx.payments) return tx.payments.map((line) => ({ instrumentId: line.instrumentId ?? '', amount: String(line.amount) }));
  return [{ instrumentId: tx.instrumentId ?? '', amount: String(tx.actualAmount ?? '') }];
}

export default function TransactionFormSheet() {
  const activeSheet = useUiStore((s) => s.activeSheet);
  const closeSheet = useUiStore((s) => s.closeSheet);
  const openSheet = useUiStore((s) => s.openSheet);
  const groups = useMetadataStore((s) => s.groups);
  const transactions = useTransactionStore((s) => s.transactions);
  const create = useTransactionStore((s) => s.create);
  const update = useTransactionStore((s) => s.update);
  const complete = useTransactionStore((s) => s.complete);
  const skip = useTransactionStore((s) => s.skip);
  const remove = useTransactionStore((s) => s.remove);

  const isTransactionSheet = activeSheet?.type === 'transaction';
  const existing =
    isTransactionSheet && activeSheet.mode === 'edit'
      ? transactions.find((tx) => tx.id === activeSheet.targetId)
      : undefined;

  const [title, setTitle] = useState('');
  const [plannedAmount, setPlannedAmount] = useState('');
  const [lines, setLines] = useState<LineState[]>([]);
  const [subCategoryId, setSubCategoryId] = useState('');
  const [instrumentId, setInstrumentId] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [date, setDate] = useState(todayDateString());
  const [notes, setNotes] = useState('');
  const [statusKind, setStatusKind] = useState<TransactionStatusKind>('planned');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [originRule, setOriginRule] = useState<{ name: string; version: number; ruleGroupId: string } | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  // A rule-derived planned occurrence is computed, not stored (architecture.md §2.5) —
  // recognizable by its synthetic id. It only becomes a real row once completed.
  const isVirtual = existing?.id.startsWith('virtual:') ?? false;

  useEffect(() => {
    setOriginRule(undefined);
    if (!existing?.ruleId || !existing.ruleGroupId) return;
    const { ruleId, ruleGroupId } = existing;
    Promise.all([RuleService.getVersion(ruleId), RuleService.getGroup(ruleGroupId)]).then(([version, group]) => {
      if (version && group) setOriginRule({ name: group.name, version: version.version, ruleGroupId });
    });
    // Only when the sheet shows a different rule month.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.ruleId]);

  useEffect(() => {
    if (!isTransactionSheet) return;
    if (existing) {
      setTitle(existing.title);
      setPlannedAmount(String(existing.plannedAmount));
      setLines(linesOf(existing));
      setSubCategoryId(existing.subCategoryId);
      // The planned instrument; a virtual occurrence carries its rule's default. Completing
      // starts the payments from it, changeable for this one only.
      setInstrumentId(existing.instrumentId ?? '');
      setType(existing.type);
      setDate(existing.date);
      setNotes(existing.notes ?? '');
      setStatusKind(existing.statusKind);
    } else {
      setTitle('');
      setPlannedAmount('');
      // A new entry is usually logged once paid, so it starts Completed with one empty payment.
      setLines([{ instrumentId: '', amount: '' }]);
      setSubCategoryId(''); // no default — the entry can't be added until one is picked
      setInstrumentId('');
      setType('expense');
      setDate(todayDateString());
      setNotes('');
      setStatusKind('actual');
    }
    // Re-seed the form whenever a different sheet target opens — not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTransactionSheet, activeSheet && 'targetId' in activeSheet ? activeSheet.targetId : undefined]);

  if (!isTransactionSheet) return null;

  // transactions.feature: a brand-new entry saved straight as Completed was never planned
  // (planned = 0), so it only asks for what was paid. Anything that was planned first shows
  // both amounts once completed, with actual pre-filled from planned.
  const isUnplannedCompletion = !existing && statusKind === 'actual';
  const showsBothAmounts = statusKind === 'actual' && !isUnplannedCompletion;
  // One payment looks as it always has; a second switches to numbered lines with a total.
  const completing = statusKind === 'actual';
  const split = completing && lines.length > 1;
  const firstLine = lines[0] ?? { instrumentId: '', amount: '' };
  const total = lines.reduce((sum, line) => roundMoney(sum + (Number(line.amount) || 0)), 0);

  function setLine(index: number, patch: Partial<LineState>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  /** A line's picker never offers an instrument another line already pays with. */
  function instrumentOptions(index: number) {
    const taken = new Set(lines.filter((_, i) => i !== index).map((line) => line.instrumentId).filter(Boolean));
    return leafOptions(groups, 'paymentMode', lines[index]?.instrumentId || undefined)
      .map((group) => ({ ...group, options: group.options.filter((option) => !taken.has(option.value)) }))
      .filter((group) => group.options.length > 0);
  }

  function handleStatusChange(next: TransactionStatusKind) {
    // Completing starts with one payment: the planned instrument at the planned amount. A
    // single payment nobody has typed into yet picks up what was typed while Planned.
    if (next === 'actual' && lines.length === 0) setLines([{ instrumentId, amount: plannedAmount }]);
    if (next === 'actual' && lines.length === 1) {
      setLine(0, { instrumentId: firstLine.instrumentId || instrumentId, amount: firstLine.amount || plannedAmount });
    }
    // A new entry typed while Completed keeps its value when switched back to Planned.
    if (next === 'planned' && !existing) {
      if (plannedAmount === '') setPlannedAmount(firstLine.amount);
      if (instrumentId === '') setInstrumentId(firstLine.instrumentId);
    }
    setStatusKind(next);
  }

  // basic-usecases.txt Cashflow #7 — statusKind is a free toggle, not a one-way "mark as
  // paid". Status is a fixed Planned/Completed pair; there is no separate label (master-data.feature).
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (isVirtual && statusKind !== 'actual') {
      setError('Editing a planned occurrence isn’t supported yet — mark it Completed to save, or edit the recurring rule instead.');
      return;
    }

    setSubmitting(true);
    const payments = completing
      ? lines.map((line) => ({ instrumentId: line.instrumentId || undefined, amount: Number(line.amount) }))
      : undefined;
    const input = {
      title,
      plannedAmount: Number(plannedAmount || 0),
      type,
      subCategoryId,
      instrumentId: instrumentId || undefined,
      date,
      notes: notes || undefined,
      statusKind,
      payments,
    };
    try {
      if (isVirtual) {
        // No real row exists yet — completing it creates one for the first time.
        await complete(existing!, { title: input.title, date: input.date, notes: input.notes, payments });
      } else if (existing) {
        await update(existing.id, input);
      } else {
        await create(input);
      }
      closeSheet();
    } catch (failure) {
      setError(
        failure instanceof PaymentValidationError || failure instanceof RuleValidationError
          ? failure.message
          : 'Couldn’t save — please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteExisting() {
    if (!existing) return;
    setSubmitting(true);
    await remove(existing.id);
    setSubmitting(false);
    closeSheet();
  }

  // The first tap only asks; the second deletes (the same two taps as Master Data's Remove).
  function handleDelete() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    void deleteExisting();
  }

  async function handleSkip() {
    setError(null);
    setSubmitting(true);
    try {
      await skip(existing!);
      closeSheet();
    } catch {
      setError('Couldn’t skip — please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const originLink = originRule && (
    <button
      type="button"
      className={styles.originLink}
      onClick={() => openSheet({ type: 'rule', mode: 'edit', targetId: originRule.ruleGroupId })}
    >
      From recurring rule: {originRule.name} · v{originRule.version}
    </button>
  );

  // A skipped rule month is a record that it never happened (architecture.md §2.5 M4): the only
  // thing to do with it is undo the skip, which plans the month again.
  if (existing?.statusKind === 'skipped') {
    return (
      <BottomSheet title={existing.title} onClose={closeSheet}>
        {originLink}
        <p className={styles.note}>Skipped — this month was never paid.</p>
        <Button type="button" variant="secondary" onClick={deleteExisting} disabled={submitting}>
          Undo skip
        </Button>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet title={existing ? existing.title : 'Add transaction'} onClose={closeSheet}>
      {originLink}
      <form className={styles.form} onSubmit={handleSubmit}>
        <FormField label="Title">
          <input
            className={formFieldStyles.input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Broadband Internet"
            required
          />
        </FormField>

        {showsBothAmounts && (
          <FormField label="Planned amount">
            <input
              className={formFieldStyles.input}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={plannedAmount}
              onChange={(e) => setPlannedAmount(e.target.value)}
              placeholder="Enter planned amount"
              required
            />
          </FormField>
        )}

        {showsBothAmounts && !split && (
          <FormField label="Actual amount">
            <input
              className={formFieldStyles.input}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={firstLine.amount}
              onChange={(e) => setLine(0, { amount: e.target.value })}
              placeholder="Enter actual amount"
              required
            />
          </FormField>
        )}

        {!showsBothAmounts && !split && (
          <FormField label="Amount">
            <input
              className={formFieldStyles.input}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={isUnplannedCompletion ? firstLine.amount : plannedAmount}
              onChange={(e) => (isUnplannedCompletion ? setLine(0, { amount: e.target.value }) : setPlannedAmount(e.target.value))}
              placeholder="Enter amount"
              required
            />
          </FormField>
        )}

        {split && (
          <div className={styles.payments}>
            {lines.map((line, index) => (
              <div key={index} className={styles.paymentLine}>
                <FormField label={`Paid with ${index + 1}`}>
                  <GroupedSelectField
                    value={line.instrumentId}
                    onChange={(value) => setLine(index, { instrumentId: value })}
                    groups={instrumentOptions(index)}
                    placeholder="None"
                    aria-label={`Paid with ${index + 1}`}
                  />
                </FormField>
                <FormField label={`Amount ${index + 1}`}>
                  <input
                    className={formFieldStyles.input}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={line.amount}
                    onChange={(e) => setLine(index, { amount: e.target.value })}
                    required
                  />
                </FormField>
                <button
                  type="button"
                  className={styles.removeLine}
                  aria-label={`Remove payment ${index + 1}`}
                  onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </div>
            ))}
            <p className={styles.total}>Actual amount {formatCurrency(total)}</p>
          </div>
        )}

        {completing && (
          <button
            type="button"
            className={styles.addLine}
            onClick={() => setLines((current) => [...current, { instrumentId: '', amount: '' }])}
          >
            + Add another instrument
          </button>
        )}

        <FormField label="Sub-category">
          <GroupedSelectField
            value={subCategoryId}
            onChange={setSubCategoryId}
            groups={leafOptions(groups, 'category', existing?.subCategoryId)}
            placeholder="Select sub-category"
            required
            aria-label="Sub-category"
          />
        </FormField>

        {!split && (
          <FormField label="Paid with (optional)">
            {/* Planned: the planned instrument. Completed: what paid (the one payment line). */}
            <GroupedSelectField
              value={completing ? firstLine.instrumentId : instrumentId}
              onChange={(value) => (completing ? setLine(0, { instrumentId: value }) : setInstrumentId(value))}
              groups={completing ? instrumentOptions(0) : leafOptions(groups, 'paymentMode', existing?.instrumentId)}
              placeholder="None"
              aria-label="Paid with"
            />
          </FormField>
        )}

        <FormField label="Type">
          <ToggleGroup
            options={[
              { value: 'income', label: 'Income' },
              { value: 'expense', label: 'Expense' },
            ]}
            value={type}
            onChange={setType}
          />
        </FormField>

        <FormField label="Status">
          <ToggleGroup
            options={[
              { value: 'planned', label: 'Planned' },
              { value: 'actual', label: 'Completed' },
            ]}
            value={statusKind}
            onChange={handleStatusChange}
          />
        </FormField>

        <FormField label="Due Date">
          <input
            className={formFieldStyles.input}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </FormField>

        <FormField label="Notes (optional)">
          <input
            className={formFieldStyles.input}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add some details..."
          />
        </FormField>

        {error && <p className={styles.error}>{error}</p>}

        <Button type="submit" disabled={submitting || !subCategoryId}>
          Save
        </Button>

        {isVirtual && (
          <Button type="button" variant="secondary" onClick={handleSkip} disabled={submitting}>
            Skip this month
          </Button>
        )}

        {existing && !isVirtual && (
          <Button type="button" variant="destructive" onClick={handleDelete} disabled={submitting}>
            {confirmingDelete ? 'Delete permanently' : 'Delete'}
          </Button>
        )}
      </form>
    </BottomSheet>
  );
}
