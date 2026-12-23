import { useSyncExternalStore } from 'react';
import { SyncService, type SyncStatus } from '../../services/SyncService';

/** The cloud backup's state, kept current while the screen is open. */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(SyncService.subscribe, SyncService.getStatus);
}
