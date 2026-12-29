import { beforeAll, beforeEach } from 'vitest';
import { db } from '../repositories/dexie/db';
import { cryptoService } from '../services/CryptoService';
import { MetadataService } from '../services/MetadataService';

/**
 * Call at the top of a service-layer test file (before any `describe`). Unlocks
 * CryptoService once for the whole file — with few PBKDF2 iterations, since the real 600,000
 * are deliberately slow and only CryptoService/AuthService tests need them — and clears every
 * Dexie table before each test so tests don't leak state.
 */
export function setUpTestDatabase(): void {
  beforeAll(async () => {
    if (!cryptoService.isUnlocked) {
      await cryptoService.setUpPassphrase('test-passphrase-not-for-real-use', 1_000);
    }
  });

  beforeEach(async () => {
    await Promise.all([
      db.transactions.clear(),
      db.ruleGroups.clear(),
      db.ruleVersions.clear(),
      db.metadataGroups.clear(),
      db.syncOutbox.clear(),
      db.syncState.clear(),
      db.syncMeta.clear(),
      db.monthCacheMeta.clear(),
      db.authConfig.clear(),
      db.fySummaries.clear(),
    ]);
  });
}

/**
 * Seeds the starter Master Data and returns a lookup of leaf ids by label ("House Rent",
 * "Cash"). Rules only accept sub-categories and instruments that exist (architecture.md
 * §2.4 V8). `instrument(mode, label)` adds a card or UPI handle under a payment mode.
 */
export async function seedMasterData(): Promise<{
  leaf: (label: string) => string;
  instrument: (mode: string, label: string) => Promise<string>;
}> {
  await MetadataService.ensureSeeded();
  const groups = await MetadataService.list();
  return {
    leaf: (label) => {
      const item = groups.flatMap((g) => g.items).find((i) => i.label === label);
      if (!item) throw new Error(`No Master Data item "${label}"`);
      return item.id;
    },
    instrument: async (mode, label) => {
      const group = groups.find((g) => g.name === mode)!;
      const updated = await MetadataService.addItem(group.id, { label });
      return updated.items.find((i) => i.label === label)!.id;
    },
  };
}
