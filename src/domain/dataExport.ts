import { EXPORT_APP, EXPORT_FORMAT, type DataSnapshot, type ExportFile } from '../models/DataExport';

/** A file that can't be imported, worded for the screen. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

export function buildExportFile(snapshot: DataSnapshot, exportedAt: Date): ExportFile {
  return { app: EXPORT_APP, format: EXPORT_FORMAT, exportedAt: exportedAt.toISOString(), ...snapshot };
}

export function exportFileName(exportedAt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `finoPlanner-export-${exportedAt.getFullYear()}-${pad(exportedAt.getMonth() + 1)}-${pad(exportedAt.getDate())}.json`;
}

type Obj = Record<string, unknown>;

const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const optional = (value: unknown, test: (v: unknown) => boolean) => value === undefined || test(value);
const oneOf = (...allowed: string[]) => (value: unknown) => typeof value === 'string' && allowed.includes(value);

const NOT_OURS = 'This isn’t a finoPlanner export file.';

/** Checks one list: every row an object with its own id and the right shape, no id used twice. */
function checkRows(rows: unknown, name: string, singular: string, valid: (row: Obj) => boolean): Obj[] {
  if (!Array.isArray(rows)) throw new ImportError(`This file is incomplete: it has no ${name}.`);
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    if (!isObject(row) || !isString(row.id) || !valid(row)) {
      throw new ImportError(`This file can’t be read: ${singular} ${index + 1} is not valid.`);
    }
    if (seen.has(row.id)) throw new ImportError(`This file can’t be read: ${singular} ${index + 1} repeats an earlier id.`);
    seen.add(row.id);
  });
  return rows as Obj[];
}

/**
 * Turns the text of an export file into the data it holds, or throws ImportError saying why not.
 * Nothing is written here: the check is complete before anything on the device is touched.
 */
export function parseExportFile(text: string): DataSnapshot {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new ImportError(NOT_OURS);
  }
  if (!isObject(file) || file.app !== EXPORT_APP || !isNumber(file.format)) throw new ImportError(NOT_OURS);
  if (file.format > EXPORT_FORMAT) {
    throw new ImportError('This file was made by a newer version of finoPlanner. Update the app and try again.');
  }

  const metadataGroups = checkRows(
    file.metadataGroups,
    'categories and payment modes',
    'category or payment mode',
    (g) =>
      oneOf('category', 'paymentMode')(g.key) &&
      isString(g.name) &&
      Array.isArray(g.items) &&
      g.items.every((i) => isObject(i) && isString(i.id) && isString(i.label) && typeof i.archived === 'boolean'),
  );
  const ruleGroups = checkRows(
    file.ruleGroups,
    'recurring rules',
    'rule',
    (g) =>
      isString(g.name) &&
      oneOf('income', 'expense')(g.type) &&
      isString(g.subCategoryId) &&
      oneOf('active', 'paused', 'stopped')(g.status) &&
      isString(g.startsOn) &&
      isNumber(g.revision),
  );
  const groupIds = new Set(ruleGroups.map((g) => g.id as string));
  const ruleVersions = checkRows(
    file.ruleVersions,
    'rule versions',
    'rule version',
    (v) =>
      isString(v.ruleGroupId) &&
      groupIds.has(v.ruleGroupId) &&
      isNumber(v.version) &&
      oneOf('latest', 'old', 'replaced')(v.state) &&
      isString(v.startDate) &&
      isNumber(v.amount) &&
      oneOf('monthly', 'quarterly', 'yearly')(v.repeats) &&
      isNumber(v.dayOfMonth),
  );
  const transactions = checkRows(
    file.transactions,
    'transactions',
    'transaction',
    (t) =>
      isString(t.title) &&
      isNumber(t.plannedAmount) &&
      optional(t.actualAmount, isNumber) &&
      oneOf('income', 'expense')(t.type) &&
      isString(t.subCategoryId) &&
      isString(t.date) &&
      oneOf('planned', 'actual', 'skipped')(t.statusKind) &&
      typeof t.monthKey === 'string' &&
      /^\d{4}-\d{2}$/.test(t.monthKey) &&
      isNumber(t.year),
  );

  return { metadataGroups, ruleGroups, ruleVersions, transactions } as unknown as DataSnapshot;
}

/** What an import will bring in, for the confirmation line. */
export function describeSnapshot(snapshot: DataSnapshot): string {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [
    count(snapshot.transactions.length, 'transaction', 'transactions'),
    count(snapshot.ruleGroups.length, 'recurring rule', 'recurring rules'),
    count(snapshot.metadataGroups.filter((g) => g.key === 'category').length, 'category', 'categories'),
  ].join(', ');
}
