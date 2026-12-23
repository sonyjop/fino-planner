import { buildExportFile, exportFileName, parseExportFile } from '../domain/dataExport';
import type { DataSnapshot } from '../models/DataExport';
import { dataTransferRepository } from '../repositories';

/** Export and import (Settings). The file is plain text — nothing in it is encrypted. */
export const DataTransferService = {
  /** Everything on this device as the text of an export file, and the name to save it under. */
  async buildExport(now: Date = new Date()): Promise<{ fileName: string; text: string }> {
    const snapshot = await dataTransferRepository.readAll();
    return { fileName: exportFileName(now), text: JSON.stringify(buildExportFile(snapshot, now), null, 2) };
  },

  /** Checks the text of a file without touching anything; throws ImportError if it can't be used. */
  parse(text: string): DataSnapshot {
    return parseExportFile(text);
  },

  /** Replaces everything on this device with the snapshot (one database transaction). */
  async replaceWith(snapshot: DataSnapshot): Promise<void> {
    await dataTransferRepository.replaceAll(snapshot);
  },
};
