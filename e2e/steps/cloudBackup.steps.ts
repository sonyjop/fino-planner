import { expect } from '@playwright/test';
import { APP_SLUG } from '../../src/config/app';
import { FAKE_CLOUD_DATA_KEY, FAKE_USER_KEY } from '../../src/services/identity/fakeKeys';
import { Given, Then } from '../support/app';

type Doc = Record<string, unknown> & { id: string; iv?: string; deleted?: boolean };
type Cloud = Record<string, Record<string, Record<string, Doc>>>;

const COLLECTION = { transaction: 'transactions', rule: 'rules' } as const;

async function readCloud(page: import('@playwright/test').Page): Promise<Cloud> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), FAKE_CLOUD_DATA_KEY);
}

/** Every document of the signed-in test account, in one collection. */
async function documents(page: import('@playwright/test').Page, collection: string): Promise<Doc[]> {
  const cloud = await readCloud(page);
  return Object.values(cloud['e2e-user']?.[collection] ?? {});
}

async function remember(app: import('../support/app').App): Promise<void> {
  const cloud = await readCloud(app.page);
  app.scratch.cloudIvs = Object.fromEntries(
    Object.values(cloud['e2e-user'] ?? {}).flatMap((docs) => Object.values(docs).map((d) => [d.id, d.iv] as const)),
  );
}

Then(/^the cloud holds (\d+) (transaction|rule)s?$/, async ({ app, page }, count: string, kind: 'transaction' | 'rule') => {
  await expect
    .poll(async () => (await documents(page, COLLECTION[kind])).filter((d) => !d.deleted).length, { message: `cloud ${kind}s` })
    .toBe(Number(count));
  await remember(app);
});

Then(/^the cloud holds (\d+) deleted records?$/, async ({ page }, count: string) => {
  await expect
    .poll(async () => {
      const cloud = (await readCloud(page))['e2e-user'] ?? {};
      return Object.values(cloud).flatMap((docs) => Object.values(docs)).filter((d) => d.deleted).length;
    })
    .toBe(Number(count));
  const cloud = (await readCloud(page))['e2e-user'] ?? {};
  for (const doc of Object.values(cloud).flatMap((docs) => Object.values(docs)).filter((d) => d.deleted)) {
    expect(doc.cipherPayload, 'a deletion marker carries no content').toBeUndefined();
  }
});

/** How many uploads the device still has waiting, read from its own database. */
async function waitingUploads(page: import('@playwright/test').Page): Promise<number> {
  return page.evaluate(
    (name) =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const count = database.transaction('syncOutbox').objectStore('syncOutbox').count();
          count.onsuccess = () => {
            database.close();
            resolve(count.result);
          };
        };
      }),
    APP_SLUG,
  );
}

Given(/^everything so far has been backed up$/, async ({ app, page }) => {
  await expect.poll(() => waitingUploads(page), { message: 'uploads waiting' }).toBe(0);
  await remember(app);
});

Given(/^the cloud holds the starter categories$/, async ({ app, page }) => {
  await expect.poll(async () => (await documents(page, 'metadata')).length).toBeGreaterThan(5);
  await remember(app);
});

Then(/^the cloud copies show no title, amount or category$/, async ({ page }) => {
  const cloud = (await readCloud(page))['e2e-user'] ?? {};
  const allowed = ['id', 'changedAt', 'syncedAt', 'deleted', 'schemaVersion', 'cipherPayload', 'iv'];
  const docs = Object.values(cloud).flatMap((docs) => Object.values(docs));
  expect(docs.length).toBeGreaterThan(0);
  for (const doc of docs) {
    expect(Object.keys(doc).every((key) => allowed.includes(key)), `fields of ${doc.id}: ${Object.keys(doc)}`).toBe(true);
  }
  const text = JSON.stringify(cloud);
  for (const plain of ['Rent', 'House Rent', 'Housing', '24000', 'subCategoryId', 'plannedAmount']) {
    expect(text, `"${plain}" must not appear in the cloud copy`).not.toContain(plain);
  }
});

Then(/^the cloud copy has been replaced$/, async ({ app, page }) => {
  const before = app.scratch.cloudIvs as Record<string, string | undefined>;
  await expect
    .poll(async () => {
      const cloud = (await readCloud(page))['e2e-user'] ?? {};
      const docs = Object.values(cloud).flatMap((c) => Object.values(c));
      return docs.some((d) => before[d.id] !== undefined && d.iv !== before[d.id]);
    })
    .toBe(true);
});

Then(/^a cloud copy of the Master Data has been replaced$/, async ({ app, page }) => {
  const before = app.scratch.cloudIvs as Record<string, string | undefined>;
  await expect
    .poll(async () => (await documents(page, 'metadata')).some((d) => before[d.id] !== undefined && d.iv !== before[d.id]))
    .toBe(true);
});

Given(/^I am no longer signed in$/, async ({ page }) => {
  await page.evaluate((key) => localStorage.removeItem(key), FAKE_USER_KEY);
});

Given(/^the cloud has been emptied and the backup forgotten$/, async ({ page }) => {
  await page.evaluate((key) => localStorage.removeItem(key), FAKE_CLOUD_DATA_KEY);
  // The device forgets that it ever queued its records, as a phone updated from before this build does.
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(['syncOutbox', 'syncState'], 'readwrite');
          tx.objectStore('syncOutbox').clear();
          tx.objectStore('syncState').clear();
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    APP_SLUG,
  );
});
