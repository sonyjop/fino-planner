import { db, type OutboxEntityType } from './db';

/**
 * Queues an upload of one record. Call it inside the same database transaction as the write it
 * describes (that transaction must include `db.syncOutbox` and `db.syncMeta`), so nothing is
 * saved without being queued. A record has one waiting entry: a newer change replaces the older
 * one, so several edits upload once, as the record stands. The change time is also kept in
 * `syncMeta`, which is what a change arriving from another device is compared with.
 */
export async function queueChange(
  entityType: OutboxEntityType,
  entityId: string,
  op: 'upsert' | 'delete',
  at: string = new Date().toISOString(),
): Promise<void> {
  await db.syncOutbox.where('[entityType+entityId]').equals([entityType, entityId]).delete();
  await db.syncOutbox.add({ entityType, entityId, op, createdAt: at, attempts: 0 });
  await db.syncMeta.put({ entityType, entityId, changedAt: at, deleted: op === 'delete' });
}

export async function queueChanges(entityType: OutboxEntityType, entityIds: string[], op: 'upsert' | 'delete'): Promise<void> {
  for (const id of entityIds) await queueChange(entityType, id, op);
}
