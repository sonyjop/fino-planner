import { expect, type Page } from "@playwright/test";
import type { DataTable } from "@cucumber/cucumber";
import { APP_SLUG } from "../../src/config/app";
import {
  FAKE_CLOUD_DATA_KEY,
  FAKE_CLOUD_KEY,
} from "../../src/services/identity/fakeKeys";
import { App, Given, Then, When } from "../support/app";

// "The other device" is a second browser profile. The stand-in cloud lives in each profile's own
// browser storage, so "receives what the other device has uploaded" copies the documents that are
// newer or missing across — which is what one shared cloud would hold.

type Doc = Record<string, unknown> & {
  id: string;
  changedAt: string;
  syncedAt?: string;
};
type Cloud = Record<string, Record<string, Record<string, Doc>>>;

/** A device that hasn't opened the app yet has no browser storage to read or write. */
const notOpened = (page: Page): boolean => !page.url().startsWith("http");

async function readCloud(page: Page): Promise<Cloud> {
  if (notOpened(page)) return {};
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
    FAKE_CLOUD_DATA_KEY,
  );
}

const newest = (cloud: Cloud): number =>
  Math.max(
    0,
    ...Object.values(cloud).flatMap((c) =>
      Object.values(c).flatMap((docs) =>
        Object.values(docs).map((d) => Number(d.syncedAt ?? 0)),
      ),
    ),
  );

/** Copies every document that is newer than (or missing from) the target's copy, stamped as just stored. */
async function copyCloud(from: Page, to: Page): Promise<void> {
  const source = await readCloud(from);
  const target = await readCloud(to);
  let seq = newest(target);
  for (const [uid, collections] of Object.entries(source)) {
    for (const [collection, docs] of Object.entries(collections)) {
      for (const doc of Object.values(docs)) {
        const mine = ((target[uid] ??= {})[collection] ??= {});
        if (mine[doc.id] && mine[doc.id].changedAt >= doc.changedAt) continue;
        mine[doc.id] = { ...doc, syncedAt: String(++seq).padStart(12, "0") };
      }
    }
  }
  const value = JSON.stringify(target);
  if (notOpened(to)) {
    // Written when the page first loads, as if this device's storage had come with it.
    await to.addInitScript(
      ([key, text]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, text);
      },
      [FAKE_CLOUD_DATA_KEY, value] as const,
    );
  } else {
    await to.evaluate(([key, text]) => localStorage.setItem(key, text), [
      FAKE_CLOUD_DATA_KEY,
      value,
    ] as const);
  }
}

async function waitingUploads(page: Page): Promise<number> {
  return page.evaluate(
    (name) =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const count = database
            .transaction("syncOutbox")
            .objectStore("syncOutbox")
            .count();
          count.onsuccess = () => {
            database.close();
            resolve(count.result);
          };
        };
      }),
    APP_SLUG,
  );
}

function other(app: App): App {
  const device = app.scratch.other as App | undefined;
  if (!device) throw new Error("This scenario has no other device");
  return device;
}

async function uploaded(device: App): Promise<void> {
  await expect
    .poll(() => waitingUploads(device.page), {
      message: "the other device is still uploading",
    })
    .toBe(0);
}

Given(
  /^my account has another device with the passphrase "([^"]*)"$/,
  async ({ app, page, browser, baseURL }, passphrase: string) => {
    const context = await browser.newContext({ baseURL });
    const device = new App(await context.newPage());
    if (app.clockNow !== null)
      await device.page.clock.setFixedTime(app.clockNow);
    await device.open();
    await device.setUpPassphrase(passphrase);
    await uploaded(device);
    app.scratch.other = device;
    app.scratch.otherContext = context;
    // The account's key profile is what lets this device unlock with the same passphrase.
    const profile = await device.page.evaluate(
      (key) => localStorage.getItem(key),
      FAKE_CLOUD_KEY,
    );
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      [FAKE_CLOUD_KEY, profile ?? "{}"] as const,
    );
  },
);

Given(
  /^the other device holds these transactions:$/,
  async ({ app }, table: DataTable) => {
    await other(app).thenReturn(async () => {
      for (const row of table.hashes()) await other(app).addTransaction(row);
    });
    await uploaded(other(app));
  },
);

When(
  /^the other device adds these transactions:$/,
  async ({ app }, table: DataTable) => {
    await other(app).thenReturn(async () => {
      for (const row of table.hashes()) await other(app).addTransaction(row);
    });
    await uploaded(other(app));
  },
);

When(
  /^the other device adds these instruments:$/,
  async ({ app }, table: DataTable) => {
    await other(app).thenReturn(async () => {
      for (const row of table.hashes()) await other(app).addInstrument(row);
    });
    await uploaded(other(app));
  },
);

When(
  /^the other device's date is (\d{1,2} \w+ \d{4})$/,
  async ({ app }, date: string) => {
    await other(app).setToday(date);
  },
);

When(
  /^the other device changes the amount of "([^"]*)" to "([^"]*)"$/,
  async ({ app }, title: string, amount: string) => {
    const device = other(app);
    await (await device.row(title)).click();
    await device.fill("Amount", amount);
    await device.tap("Save");
    await device.expectSheetClosed();
    await uploaded(device);
  },
);

When(/^the other device deletes "([^"]*)"$/, async ({ app }, title: string) => {
  const device = other(app);
  await (await device.row(title)).click();
  await device.tap("Delete");
  await device.tap("Delete permanently");
  await device.expectSheetClosed();
  await uploaded(device);
});

/** Makes this device's own uploads available to the other one too, as a shared cloud would. */
async function exchange(app: App): Promise<void> {
  if (!notOpened(app.page))
    await expect
      .poll(() => waitingUploads(app.page), {
        message: "this device is still uploading",
      })
      .toBe(0);
  await copyCloud(app.page, other(app).page);
  await copyCloud(other(app).page, app.page);
}

When(
  /^this device receives what the other device has uploaded$/,
  async ({ app, page }) => {
    await exchange(app);
    // Coming back online is one of the moments a device looks for news.
    if (!notOpened(page))
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
  },
);

When(
  /^the cloud copy reaches this device without a notification$/,
  async ({ app }) => {
    await exchange(app);
  },
);

Then(
  /^Master Data lists the same categories as the other device$/,
  async ({ app, page }) => {
    const mine = await page.getByTestId("total-categories").innerText();
    const device = other(app);
    await device.ensureTab("Master Data");
    await expect(device.page.getByTestId("total-categories")).toHaveText(mine);
  },
);

Then(/^nothing waits to upload from this device$/, async ({ page }) => {
  await expect.poll(() => waitingUploads(page)).toBe(0);
});

Then(/^I do not see the "([^"]*)" screen$/, async ({ app }, name: string) => {
  await expect(app.heading(name)).toBeHidden();
});
