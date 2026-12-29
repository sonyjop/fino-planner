import type { MetadataGroup } from '../../models/MetadataGroup';
import type { MetadataRepository } from '../interfaces/MetadataRepository';
import { db } from './db';
import { queueChange } from './outbox';

/**
 * No encryption here by design (architecture.md §8.1/§8.3) — Master Data holds
 * labels and enum values, no monetary figures, so it's stored in the clear and
 * implements the domain interface directly (no Encrypting wrapper needed).
 */
export class DexieMetadataRepository implements MetadataRepository {
  async getAll(): Promise<MetadataGroup[]> {
    return db.metadataGroups.toArray();
  }

  async getById(id: string): Promise<MetadataGroup | undefined> {
    return db.metadataGroups.get(id);
  }

  async getByKey(key: string): Promise<MetadataGroup[]> {
    return db.metadataGroups.where('key').equals(key).toArray();
  }

  async save(group: MetadataGroup): Promise<void> {
    await db.transaction('rw', db.metadataGroups, db.syncOutbox, db.syncMeta, async () => {
      await db.metadataGroups.put(group);
      await queueChange('metadata', group.id, 'upsert');
    });
  }

  async delete(id: string): Promise<void> {
    await db.transaction('rw', db.metadataGroups, db.syncOutbox, db.syncMeta, async () => {
      await db.metadataGroups.delete(id);
      await queueChange('metadata', id, 'delete');
    });
  }

  // One read-write transaction: IndexedDB runs overlapping ones on this store one after
  // another (across tabs too), so a second caller sees the first caller's groups.
  async seedIfEmpty(groups: MetadataGroup[]): Promise<void> {
    await db.transaction('rw', db.metadataGroups, db.syncOutbox, db.syncMeta, async () => {
      if ((await db.metadataGroups.count()) > 0) return;
      await db.metadataGroups.bulkAdd(groups);
      for (const group of groups) await queueChange('metadata', group.id, 'upsert');
    });
  }
}
