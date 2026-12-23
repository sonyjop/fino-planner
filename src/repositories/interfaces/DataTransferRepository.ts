import type { DataSnapshot } from '../../models/DataExport';

/** Whole-database reads and writes, for export and import. */
export interface DataTransferRepository {
  /** Everything the person entered, decrypted. */
  readAll(): Promise<DataSnapshot>;
  /**
   * Replaces everything with the snapshot in one database transaction: it all lands or the
   * old data stays. Derived data (FY summaries) is cleared and rebuilt on next read.
   */
  replaceAll(snapshot: DataSnapshot): Promise<void>;
}
