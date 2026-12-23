import { db, type OutboxEntityType } from './db';

/**
 * Queues an upload of one record. Call it inside the same database transaction as the write it
 * describes (that transaction must include `db.syncOutbox`), so nothing is saved without being
 * queued. A record has one waiting entry: a newer change replaces the older one, so several
 * edits upload once, as the record stands.
 */
export async function queueChange(entityType: OutboxEntityType, entityId: string, op: 'upsert' | 'delete'): Promise<void> {
  await db.syncOutbox.where('[entityType+entityId]').equals([entityType, entityId]).delete();
  await db.syncOutbox.add({ entityType, entityId, op, createdAt: new Date().toISOString(), attempts: 0 });
}

export async function queueChanges(entityType: OutboxEntityType, entityIds: string[], op: 'upsert' | 'delete'): Promise<void> {
  for (const id of entityIds) await queueChange(entityType, id, op);
}
