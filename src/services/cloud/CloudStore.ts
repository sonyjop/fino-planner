/** The collections under `/users/{uid}` that hold the person's data (architecture.md §6.2, §10). */
export type CloudCollection = 'transactions' | 'rules' | 'metadata';

/**
 * What the cloud holds for one record: identifiers and times in the clear, everything else
 * inside the ciphertext. A deletion keeps the document with `deleted: true` and no payload, so
 * another device learns of it (F3).
 */
export interface CloudDocument {
  id: string;
  /** When the change was made, on the changing device's clock. */
  changedAt: string;
  deleted: boolean;
  schemaVersion: number;
  cipherPayload?: string;
  iv?: string;
  /**
   * When the cloud stored the change, by the cloud's own clock — set on download only. It orders
   * downloads: a device asks for what was stored after the last `syncedAt` it saw.
   */
  syncedAt?: string;
}

export const CLOUD_SCHEMA_VERSION = 1;

/** Why the cloud couldn't be reached, in the terms the backup acts on. */
export class CloudError extends Error {
  constructor(readonly code: 'offline' | 'denied' | 'failed', detail?: string) {
    super(detail ?? code);
    this.name = 'CloudError';
  }
}

export interface CloudStore {
  /** The signed-in account's id, or null when there is no session. */
  currentUid(): Promise<string | null>;
  /**
   * Writes the document unless the cloud already holds a newer change to the same record
   * (latest change wins). Throws CloudError.
   */
  putDocument(uid: string, collection: CloudCollection, doc: CloudDocument): Promise<'written' | 'skipped'>;
  /**
   * Every document stored after `after` (all of them when omitted), oldest first, each with its
   * `syncedAt`. Throws CloudError.
   */
  listChanges(uid: string, collection: CloudCollection, after?: string): Promise<CloudDocument[]>;
}
