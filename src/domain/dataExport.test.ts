import { describe, expect, it } from 'vitest';
import type { DataSnapshot } from '../models/DataExport';
import { ImportError, buildExportFile, describeSnapshot, exportFileName, parseExportFile } from './dataExport';

const snapshot: DataSnapshot = {
  metadataGroups: [
    {
      id: 'g1', key: 'category', name: 'Housing', icon: 'house', color: '#123456', isSystem: false, archived: false, order: 1,
      createdAt: '2026-11-01', updatedAt: '2026-11-01',
      items: [{ id: 'i1', label: 'House Rent', order: 1, archived: false }],
    },
  ],
  ruleGroups: [
    { id: 'r1', name: 'Rent', type: 'expense', subCategoryId: 'i1', status: 'active', startsOn: '2026-09-01', revision: 1, createdAt: '2026-09-01', updatedAt: '2026-09-01' },
  ],
  ruleVersions: [
    { id: 'v1', ruleGroupId: 'r1', version: 1, state: 'latest', startDate: '2026-09-01', amount: 24000, repeats: 'monthly', dayOfMonth: 5, createdAt: '2026-09-01' },
  ],
  transactions: [
    {
      id: 't1', title: 'Rent', plannedAmount: 24000.5, type: 'expense', subCategoryId: 'i1', date: '2026-11-05', statusKind: 'planned',
      monthKey: '2026-11', year: 2026, createdAt: '2026-11-01', updatedAt: '2026-11-01',
    },
  ],
};

const text = (change: (file: Record<string, unknown>) => void = () => undefined) => {
  const file = JSON.parse(JSON.stringify(buildExportFile(snapshot, new Date('2026-11-02T10:00:00Z'))));
  change(file);
  return JSON.stringify(file);
};

describe('export file', () => {
  it('is named for the day it was made', () => {
    expect(exportFileName(new Date(2026, 10, 2))).toBe('finoPlanner-export-2026-11-02.json');
  });

  it('reads back exactly what was written, paise included', () => {
    expect(parseExportFile(text())).toEqual(snapshot);
  });

  it('describes what it holds', () => {
    expect(describeSnapshot(snapshot)).toBe('1 transaction, 1 recurring rule, 1 category');
  });
});

describe('parseExportFile', () => {
  const refuses = (change: (file: Record<string, unknown>) => void, message: RegExp) =>
    expect(() => parseExportFile(text(change))).toThrow(message);

  it('refuses text that is not JSON, or JSON that is not ours', () => {
    expect(() => parseExportFile('not json')).toThrow(ImportError);
    expect(() => parseExportFile('{"hello":1}')).toThrow(/isn’t a finoPlanner export file/);
    expect(() => parseExportFile('[]')).toThrow(/isn’t a finoPlanner export file/);
  });

  it('refuses a file from a newer version', () => {
    refuses((f) => (f.format = 2), /newer version/);
  });

  it('refuses a file with a list missing', () => {
    refuses((f) => delete f.transactions, /no transactions/);
  });

  it('refuses a transaction that is malformed, naming its place', () => {
    refuses((f) => ((f.transactions as Record<string, unknown>[])[0].monthKey = 'November'), /transaction 1 is not valid/);
    refuses((f) => ((f.transactions as Record<string, unknown>[])[0].plannedAmount = '24000'), /transaction 1 is not valid/);
    refuses((f) => ((f.transactions as Record<string, unknown>[])[0].statusKind = 'done'), /transaction 1 is not valid/);
  });

  it('refuses an id used twice', () => {
    refuses((f) => (f.transactions as unknown[]).push((f.transactions as unknown[])[0]), /repeats an earlier id/);
  });

  it('refuses a rule version whose rule is not in the file', () => {
    refuses((f) => ((f.ruleVersions as Record<string, unknown>[])[0].ruleGroupId = 'missing'), /rule version 1 is not valid/);
  });
});
