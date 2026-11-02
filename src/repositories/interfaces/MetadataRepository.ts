import type { MetadataGroup } from '../../models/MetadataGroup';

export interface MetadataRepository {
  getAll(): Promise<MetadataGroup[]>;
  getById(id: string): Promise<MetadataGroup | undefined>;
  /** All groups sharing a key, e.g. every 'category' group. */
  getByKey(key: string): Promise<MetadataGroup[]>;
  save(group: MetadataGroup): Promise<void>; // upsert
  delete(id: string): Promise<void>;
  /**
   * Saves the groups only if there are none yet, as one atomic step — two callers at
   * once (two tabs, or a dev double-mount) seed exactly once.
   */
  seedIfEmpty(groups: MetadataGroup[]): Promise<void>;
}
