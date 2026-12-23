import { describe, expect, it } from 'vitest';
import { setUpTestDatabase } from '../../../test/dbTestUtils';
import type { DataSnapshot } from '../../../models/DataExport';
import { dataTransferRepository } from '../..';
import { db } from '../db';

setUpTestDatabase();

const snapshot: DataSnapshot = {
  metadataGroups: [
    {
      id: 'g1', key: 'category', name: 'Housing', icon: 'house', color: '#123456', isSystem: false, archived: false, order: 1,
      createdAt: '2026-11-01', updatedAt: '2026-11-01',
      items: [{ id: 'i1', label: 'House Rent', order: 1, archived: false }],
    },
  ],
  ruleGroups: [
    { id: 'r1', name: 'Rent', type: 'expense', subCategoryId: 'i1', status: 'active', startsOn: '2026-09-01', revision: 3, createdAt: '2026-09-01', updatedAt: '2026-09-01' },
  ],
  ruleVersions: [
    { id: 'v1', ruleGroupId: 'r1', version: 1, state: 'latest', startDate: '2026-09-01', amount: 24000, repeats: 'monthly', dayOfMonth: 5, createdAt: '2026-09-01' },
  ],
  transactions: [
    {
      id: 't1', title: 'Rent', plannedAmount: 24000.5, actualAmount: 24000.5, type: 'expense', subCategoryId: 'i1', date: '2026-11-05',
      statusKind: 'actual', payments: [{ amount: 24000.5 }], notes: 'November', monthKey: '2026-11', year: 2026,
      createdAt: '2026-11-01', updatedAt: '2026-11-01',
    },
  ],
};

describe('EncryptingDataTransferRepository', () => {
  it('writes a snapshot and reads the same data back, decrypted', async () => {
    await dataTransferRepository.replaceAll(snapshot);
    expect(await dataTransferRepository.readAll()).toEqual(snapshot);
  });

  it('keeps titles and amounts out of the stored columns', async () => {
    await dataTransferRepository.replaceAll(snapshot);
    const stored = JSON.stringify(await db.transactions.toArray());
    expect(stored).not.toContain('Rent');
    expect(stored).not.toContain('24000');
  });

  it('replaces everything that was there, derived summaries included', async () => {
    await dataTransferRepository.replaceAll(snapshot);
    await db.fySummaries.put({ fyStartYear: 2026, updatedAt: '2026-11-02', cipherPayload: 'x', iv: 'y' });
    const other: DataSnapshot = { ...snapshot, ruleGroups: [], ruleVersions: [], metadataGroups: [], transactions: [{ ...snapshot.transactions[0], id: 't2', title: 'Fuel' }] };
    await dataTransferRepository.replaceAll(other);
    expect(await dataTransferRepository.readAll()).toEqual(other);
    expect(await db.fySummaries.count()).toBe(0);
  });

  it('leaves the old data in place when the write fails', async () => {
    await dataTransferRepository.replaceAll(snapshot);
    const clash: DataSnapshot = { ...snapshot, transactions: [snapshot.transactions[0], snapshot.transactions[0]] };
    await expect(dataTransferRepository.replaceAll(clash)).rejects.toThrow();
    expect(await dataTransferRepository.readAll()).toEqual(snapshot);
  });

  it('exports an empty database as empty lists', async () => {
    expect(await dataTransferRepository.readAll()).toEqual({ metadataGroups: [], ruleGroups: [], ruleVersions: [], transactions: [] });
  });
});
