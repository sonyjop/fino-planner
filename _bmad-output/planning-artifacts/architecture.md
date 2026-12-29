---
title: Personal Finance Planner — Architecture (v1)
status: validated
updated: 2026-11-09
---

# Personal Finance Planner — Design Document (v1)

Single-user, offline-first, local-first SPA. Mobile-first for iPhone 16 Pro Safari, with a lightweight responsive pass for regular laptop-browser use. Hosted as a static build on GitHub Pages. Local persistence now (Dexie/IndexedDB); Firestore is designed for, not built, in v1 — except the sync **shape** (outbox, cache metadata), which is worth laying down now since it touches the schema.

Sections marked **[ASSUMPTION]** are places I inferred beyond what you said — please confirm or correct those specifically.

---

## 1. Technology Selections

| Concern | Choice | Why |
|---|---|---|
| UI library | React 18 + TypeScript | Type safety across model/service/repository layers |
| Build tool | Vite | Fast, clean static output, trivial GitHub Pages `base` path config |
| State management | Zustand | Thin, no boilerplate, plays well with a service layer underneath |
| Styling | CSS Modules | One `.module.css` per component — zero styling logic in JSX |
| Local persistence | Dexie.js (IndexedDB) | Async, promise-based, good TS support |
| Cloud persistence | Firebase Firestore | Interface + outbox shape designed now; `FirestoreRepository` implementations come later |
| Sync boundary | Local Dexie writes synchronous; remote pushed via a persisted **outbox queue** | See §5 — no new library, just a Dexie table + a small `SyncService` |
| Routing | None — tab state in the UI store | 4 tabs + sheets; avoids GitHub Pages subpath/deep-link complexity |
| Annual Summary visuals | Plain HTML tables (monthwise + category), no charting library | Readable on a phone with compact amounts; add a chart library later only if a visual trend view is wanted |
| Date handling | date-fns **[ASSUMPTION — easy to swap]** | Tree-shakeable |
| ID generation | nanoid **[ASSUMPTION — easy to swap]** | Small, collision-safe, offline-safe |
| Hosting/CI | GitHub Pages via GitHub Actions | Free, matches "low-cost git-like platform" |
| Testing | Vitest + React Testing Library **[ASSUMPTION, not elaborated below]** | Native Vite pairing, not load-bearing |

---

## 2. Domain Model

### 2.1 The planned-vs-actual rule

Every transaction carries two things that decide planned vs. actual:

- **`date`** — the operative date. Defaults to *today* at entry time unless changed. Drives month/year bucketing.
- **`statusKind`** — a fixed, code-level marker: `'planned' | 'actual'`. Structural — the dashboard's balance math and Upcoming/Completed split depend on it.

`statusKind` is **freely bidirectional**, via one unified control in the transaction sheet — not a one-way "mark as paid." It can be set directly at creation time too (logging something already paid skips the planned step entirely), and an already-`actual` transaction can be moved back to `planned` (undo). basic-usecases.txt Cashflow #7.

Status is **not Master Data**: `'planned' | 'actual'` (shown as Planned / Completed) is the complete, fixed list, defined in code. There is no separate cosmetic status label and no user-defined status. The row pill is derived from `statusKind` alone. (`features/master-data.feature`)

### 2.2 Master Data — two two-level hierarchies

Behaviour is specified in `features/master-data.feature`. Master Data holds two hierarchies built from the same `MetadataGroup` → `MetadataItem` primitive:

| Hierarchy | Group (parent) | Item (leaf) | Who manages it |
|---|---|---|---|
| Categories | `key: 'category'`: Housing, Essentials, Income… | sub-category: House Rent, Grocery… | User: add, rename, recolour, archive |
| Payment | `key: 'paymentMode'`: exactly seven fixed groups (Credit Card, Debit Card, UPI, Net Banking, Cash, Wallet, Meal Card) | instrument: "HDFC Regalia ••4321", "GPay (SBI Savings)" | Modes are system-defined and immutable. Instruments are user-managed, except the built-in "Cash" instrument |

Rules that keep every unit consistent:

- **Only the leaf is stored.** Transactions and rules record `subCategoryId`, and optionally `instrumentId`. The category and payment mode are always **derived** through the item → group index, never stored, so they can't disagree. Item ids are globally unique (nanoid), so a leaf id alone resolves its parent.
- **A leaf never changes parent.** A sub-category can't move to another category, and an instrument can't move to another mode. Otherwise derived history would silently re-file.
- **Type is independent of category.** `type` lives on the transaction or rule; any sub-category may be used for income or expense.
- **Archive, never delete, once used.** Groups and items carry `archived`. Archived entries are hidden from pickers but always resolvable for display and aggregation. Archiving a category archives its sub-categories; restoring a sub-category restores its parent. Permanent deletion is allowed only while `firstUsedAt` is unset. That flag is stamped the first time any transaction or rule version references the entry, and never cleared, so "ever used" survives the deletion of the transaction that used it.
- **No sensitive numbers.** Master Data is stored unencrypted (§8.1). An instrument holds a nickname plus optional `last4` (exactly 4 digits). A nickname containing a run of more than 4 digits is rejected.
- **No other enumerations in v1.** The old `status` and `account` groups are gone. Custom user-defined groups are out of scope. Payment mode and instrument are descriptive only: no balances or transfers in v1.
- **Seeding** happens on first run only, as one atomic step (`metadataRepository.seedIfEmpty`, a single read-write transaction), so overlapping first-run loads — two tabs, or React StrictMode's double effect in dev — seed exactly once. Starter categories come with their sub-categories; the seven payment modes come with the system "Cash" instrument under Cash. Meal Card (added 2026-11-13) is for employer meal-benefit cards such as Pluxee, whose balance can only be spent on food.

```ts
interface MetadataGroup {
  id: string;
  key: 'category' | 'paymentMode';
  systemCode?: 'creditCard' | 'debitCard' | 'upi' | 'netBanking' | 'cash' | 'wallet' | 'mealCard'; // paymentMode groups only
  name: string;
  icon: string;
  color: string;
  isSystem: boolean;      // true for the seven payment modes: cannot be added, renamed, reordered, archived or deleted
  archived: boolean;      // categories only
  firstUsedAt?: string;   // set on first reference by any transaction/rule (via its items); never cleared
  items: MetadataItem[];
  order: number;
  createdAt: string;
  updatedAt: string;
}

interface MetadataItem {
  id: string;             // globally unique — a leaf id alone identifies its parent group
  label: string;          // sub-category name, or instrument nickname (unique among siblings, case-insensitive)
  last4?: string;         // instruments only: exactly 4 digits, displayed as "label ••1234"
  isSystem?: boolean;     // the built-in "Cash" instrument
  order: number;
  archived: boolean;
  firstUsedAt?: string;   // set on first reference; deletion allowed only while unset
}
```

### 2.3 Transaction

```ts
interface Transaction {
  id: string;
  title: string;
  plannedAmount: number;        // what was planned; 0 when created directly as completed (unplanned)
  actualAmount?: number;        // what was actually paid/received = the total of payments; set only while 'actual'
  type: 'income' | 'expense';
  subCategoryId: string;       // → MetadataItem.id under a 'category' group; category is derived
  date: string;                 // ISO date; auto = entry date unless changed
  statusKind: 'planned' | 'actual' | 'skipped';   // skipped: a rule month never paid (§2.5 M4)
  instrumentId?: string;        // the PLANNED instrument → MetadataItem.id under a 'paymentMode' group; mode derived
  payments?: { instrumentId?: string; amount: number }[];  // how a completed transaction was paid; set only while 'actual'
  notes?: string;
  ruleId?: string;               // the rule VERSION whose terms it was recorded under (see 2.4)
  ruleGroupId?: string;          // the rule GROUP — stable across versions (see 2.4)
  occurrenceMonthKey?: string;   // 'YYYY-MM' the rule scheduled this occurrence for; set exactly when ruleGroupId is, never changed, indexed (see 2.5)
  monthKey: string;              // 'YYYY-MM', indexed
  year: number;                   // indexed
  createdAt: string;
  updatedAt: string;              // last-write-wins sync key
}
```

**Payments** (`features/transactions.feature`): a completed transaction records how it was paid as one or more lines, each an instrument and an amount above ₹0. Its `actualAmount` is always their total, and the planned amount stays separate (planned ₹100 may be paid as ₹90, ₹100 or ₹110). An instrument pays at most once per transaction, and at most one line may be left without an instrument. Completing starts with one line, the planned instrument at the planned amount. Going back to planned drops the payments and the actual amount, keeping the plan and its instrument. Every instrument in a line counts as used (§2.2). Validation lives in `src/domain/payments.ts`.

### 2.4 Recurring rule — a group of versions

Behaviour is specified in `features/recurring-rules-lifecycle.feature` and `features/recurring-rules-ui.feature`. Redesigned on 2026-11-08, after manual testing showed that version selection was broken (bugs 1, 2 and 4 in `implementation-artifacts/v1-todo.md`). Each rule below was agreed with Sony.

A rule is a **group** with one or more **versions**. The group says what the rule is and whether it runs. Each version holds the terms for one date range.

```ts
interface RuleGroup {
  id: string;
  name: string;                  // fixed at creation
  type: 'income' | 'expense';    // fixed at creation
  subCategoryId: string;         // fixed at creation; the category is derived (§2.2)
  status: 'active' | 'paused' | 'stopped';   // set by the user; "Inactive" is derived (G1)
  startsOn: string;              // first day of the earliest applied version
  endsOn?: string;               // last day of the latest version; none = never ending
  revision: number;              // +1 on every save; guards against two saves at once (V9)
  createdAt: string;
  updatedAt: string;
}

interface RuleVersion {
  id: string;                    // what a recorded month's ruleId points at
  ruleGroupId: string;
  version: number;               // 1, 2, 3… unique and consecutive in the group, never reused
  state: 'latest' | 'old' | 'replaced';      // exactly one 'latest' per group
  startDate: string;             // first day in force, inclusive
  endDate?: string;              // last day in force, inclusive; none = open-ended
  amount: number;
  instrumentId?: string;         // default instrument, pre-filled when a month is completed
  repeats: 'monthly' | 'quarterly' | 'yearly';
  dayOfMonth: number;            // 1–31, clamped to the month's last day
  monthOfYear?: number;          // yearly: its month; quarterly: the first month of the cycle
  createdAt: string;
}
```

A **recorded month** is a month for which a stored transaction of the rule exists, identified by `ruleGroupId` + `occurrenceMonthKey` (§2.5): completed, completed and then set back to planned, or skipped (Build B). It keeps the terms it was recorded under, whatever later versions say.

**The group**

- **G1 — Status.** `active`, `paused` and `stopped` are stored and set by the user (Pause, Resume, Stop rule). **Inactive** is derived and never stored: the group's `endsOn` is before today. The status shown is Stopped, else Inactive, else Paused or Active.
- **G2 — Identity is fixed.** Name, type and sub-category are set when the rule is created and never change. To change one, delete the rule while nothing is recorded, or stop it and add a new rule.
- **G3 — Paused and stopped rules plan nothing**, in any month. Recorded months always stay. Resume returns a paused rule to active. Stopped is final, and the rule becomes read-only. Pausing or stopping first records the months that fell due unpaid as skipped, and resuming records the months that fell due while paused as skipped (§2.5 M4).
- **G4 — Delete** removes the group and every version. It is allowed only while the rule has no recorded months; after that, the rule can only be stopped.

**Versions**

- **V1 — Create.** Creating a rule creates the group (`active`) and v1 (`latest`) from its start date and optional end date.
- **V2 — Exclusive ranges.** Versions apply over inclusive date ranges, and the ranges of applied (`latest` and `old`) versions never overlap. A `replaced` version applies to no day; it stays only as history.
- **V3 — A new version.** Saving changes with start date S makes vN+1 the `latest`. The version in force the day before S becomes `old` and ends on S − 1, or keeps its own end date if that is earlier. vN+1 keeps the planned end date unless it is changed.
- **V4 — Earliest start, and replacing.** S must be on or after the first day of the month after the rule's last recorded month; there is no limit while nothing is recorded. An earlier S is refused, with the earliest allowed date. Every version that starts on or after S becomes `replaced`. Because of the earliest-date limit, a replaced version never has recorded months.
- **V5 — The edit form's Start Date** is pre-filled with the latest version's start date.
  - Keep it and change the terms: the latest version is corrected, which means it is replaced by a copy with the new terms (V4).
  - Pick a later date: a new version starts on that date (V3).
  - Change only the date: the latest version moves to that date, but only while it has no recorded months. A later date replaces it, and the version before it (if any) runs until the day before. An earlier date replaces it under V4.
  - Change nothing: nothing is saved ("No changes to save").
- **V6 — Extending a rule that has ended** is a new version with a later end date, starting on or after the day after the old end. V3 keeps the old end date, so the months in between plan nothing. The rule is no longer inactive once `endsOn` is in the future.
- **V7 — Version numbers** are unique and consecutive within the group and never reused. Replaced versions keep their numbers.
- **V8 — Validation** happens in the domain, not only in the form: amount above 0; day of month 1–31; a month (1–12) for quarterly and yearly rules; end date on or after the start date; name not empty; the sub-category and instrument exist; S within V4's limit.
- **V9 — Every save is all-or-nothing.** Create, change, pause, resume, stop and delete each write in one database transaction. A save is refused, writing nothing, if the group's `revision` changed since it was read, for example by another tab.

**Where the rules live.** Everything above is pure code in `src/domain/rules.ts`, with no storage and no UI. It works on a *snapshot* (one group, its versions and its recorded months), and each `plan…` function returns a *change set*: everything one save writes.

| Function | Rules |
|---|---|
| `validateRule(input)` | V8 |
| `earliestStart(snapshot)` | V4; also gives the form its earliest date |
| `planCreate(input)` | V1 |
| `planRevision(snapshot, changes, startDate)`: no change, refused (with the reason and earliest date), or a change set | V3–V6 |
| `planPause`, `planResume`, `planStop` | G1, G3 |
| `planDelete(snapshot)` | G4 |
| `versionInForceOn(versions, date)` | V2 |
| `occurrenceFor(snapshot, year, month)` | §2.5 |
| `nextDueDate(snapshot, from)` | §2.5 |
| `ruleStatus(group, today)` | G1 |

`RuleService` loads a snapshot, calls the planner and hands the change set to `ruleRepository.commit` (§5). It holds no rule logic of its own.

### 2.5 Rule months — computed, never stored

Behaviour is specified in `features/recurring-rules-materialization.feature`.

**Planned occurrences are never persisted.** Each time a month is shown, `occurrenceFor(snapshot, year, month)`, a pure function with no I/O, works out the group's occurrence for that month from its versions:

1. **M1 —** If the group is paused or stopped, or the month doesn't overlap `startsOn`–`endsOn`, there is nothing. This is decided from the group alone, without reading versions. If the month is recorded, the stored entry stands instead of any computed one (see the merge below).
2. **M2 —** A version applies to the month when it isn't `replaced`, its schedule falls in that month, it starts on or before the month's last day, and its due date that month is on or before its end date. So a version applies to the month it starts in even when its due day comes before its start date: a rule created on 7 November for the 1st plans 1 November.
3. **M3 —** If several versions apply, the newest wins. The occurrence falls on its due date (the day clamped to the month's length), with `plannedAmount` = its amount, `instrumentId` = its default instrument, `ruleId` = its id, its `ruleGroupId`, and `occurrenceMonthKey` = the month. Its synthetic id, `virtual:<ruleId>:<monthKey>`, is never written.
4. **M4 —** A *missed month* is a month of the rule, worked out as if the rule were active, whose due date is before today and that has no entry. Completing a month records every earlier missed month as `skipped`, from the rule's start (so a month left unpaid after paying ahead is caught too), each linked to the version that applied that month, with that version's amount as planned and no actual. "Skip this month" skips only that month, past or future; a skip is undone by deleting it. Pause, stop and resume first skip every missed month (G3). Completing or skipping a month that already has an entry is refused. All of it is written with the rule in one `commit`, which bumps the group's revision. A skipped month is listed under Completed at ₹0 and counts as planned, never as committed.

**Next due** is the first occurrence on or after today whose month isn't recorded. **Last executed** is the newest date among the rule's completed months.

`TransactionService.getForMonth(year, month)` merges the computed occurrences with whatever is stored for the month: one-off entries, and recorded months. A computed occurrence is dropped when a stored row claims its **identity**, `ruleGroupId` + `occurrenceMonthKey`, wherever that row's date now sits. Claimants are found by the `occurrenceMonthKey` index, not the `monthKey` one. A completed occurrence whose date is edited into another month therefore still claims its origin month, and the month it moved into keeps its own occurrence. The row itself is bucketed by its date, so its planned and actual amounts move with it. `BalanceService.buildAnnualSummary` uses the same merge with the FY's claimants.

**Completing** is the only way an occurrence becomes a stored row. `OccurrenceService.complete` creates it with `ruleId`, `ruleGroupId` and `occurrenceMonthKey` carried over and `statusKind: 'actual'`; `update` can't change those three. A write that adds or removes a claim (complete, delete) also refreshes the FY summary of the occurrence month. Editing an occurrence without completing it isn't supported: change the rule for future months, or complete this one.

**Amounts** (`features/transactions.feature`): a planned row records `plannedAmount`. Creating a row directly as completed, with no rule behind it, records `plannedAmount: 0` and `actualAmount` = the entered value. Completing a planned row, stored or computed, keeps `plannedAmount`; `actualAmount` defaults to it unless edited. Moving back to planned clears `actualAmount` and leaves `plannedAmount` as it was.

**Annual Summary note**: the FY summary (§7) is a separate *derived* document: persisted, and recomputed by an event handler after every transaction or rule write. Rule occurrences only ever feed into that aggregate; none is ever written as a transaction.

---

## 3. Folder Structure

```
src/
  app/                    # shell composition, tab switching
  components/             # dumb presentational primitives — Card, Pill, IconBadge,
                           # BottomSheet, FormField, ToggleGroup, ChipInput, Button,
                           # ScrollableList (shared scroll container)
  screens/
    Cashflow/              # MonthSelector, NetThisMonthCard, SummaryCard,
                            # TransactionSection (scrollable), TransactionRow
    Rules/                 # RuleSearchBar, RuleStatusFilterChips, RuleRow (scrollable list)
    MasterData/            # TotalCategoriesCard, CategoryGrid, CategoryCard, PaymentModeList,
                            # ArchivedToggle
    AnnualSummary/          # FiscalYearSelector, AnnualTotalsCard, MonthlyBreakdownTable,
                            # CategoryBreakdownTable
    sheets/                 # TransactionFormSheet, RuleFormSheet, CategoryFormSheet (+ sub-categories),
                            # InstrumentFormSheet
  stores/                  # Zustand: uiStore, transactionStore, ruleStore,
                            # metadataStore, annualSummaryStore
  domain/                  # pure business rules, no storage or UI — rules.ts (§2.4)
  services/                # TransactionService, OccurrenceService, RuleService, RuleEngineService,
                            # MetadataService, BalanceService, SyncService
  repositories/
    interfaces/             # TransactionRepository, RuleRepository, MetadataRepository
    dexie/                  # db.ts (schema), Dexie*Repository implementations,
                            # DexieSyncOutbox, DexieCacheMeta
    firestore/               # placeholder only — not implemented in v1
  models/                   # pure TS types, zero React/UI imports (2.2–2.4 above)
  utils/                    # date helpers, id gen, currency formatting
  index.css                 # design tokens (CSS variables for the PDF's palette)
```

---

## 4. Component Tree

```mermaid
graph TD
  App --> AppShell
  AppShell --> Header
  AppShell --> ActiveScreen
  AppShell --> BottomNav
  AppShell --> SheetHost

  ActiveScreen --> CashflowScreen
  ActiveScreen --> RulesScreen
  ActiveScreen --> MasterDataScreen
  ActiveScreen --> AnnualSummaryScreen

  CashflowScreen --> MonthSelector
  CashflowScreen --> NetThisMonthCard
  CashflowScreen --> SummaryCardRow
  CashflowScreen --> UpcomingSection
  CashflowScreen --> CompletedSection
  CashflowScreen --> FAB
  UpcomingSection --> ScrollableList1[ScrollableList]
  CompletedSection --> ScrollableList2[ScrollableList]
  ScrollableList1 --> TransactionRow
  ScrollableList2 --> TransactionRow

  RulesScreen --> RuleSearchBar
  RulesScreen --> RuleStatusFilterChips
  RulesScreen --> ScrollableList3[ScrollableList]
  ScrollableList3 --> RuleRow
  RulesScreen --> AddRuleButton

  MasterDataScreen --> TotalCategoriesCard
  MasterDataScreen --> CategoryGrid
  CategoryGrid --> CategoryCard
  MasterDataScreen --> AddCategoryButton
  MasterDataScreen --> PaymentModeList

  AnnualSummaryScreen --> FiscalYearSelector
  AnnualSummaryScreen --> AnnualTotalsCard
  AnnualSummaryScreen --> MonthlyBreakdownTable
  AnnualSummaryScreen --> CategoryBreakdownTable

  SheetHost --> TransactionFormSheet
  SheetHost --> RuleFormSheet
  SheetHost --> CategoryFormSheet
  SheetHost --> InstrumentFormSheet
```

Shared primitives: `Card`, `Pill`, `IconBadge`, `BottomSheet`, `FormField`, `SelectField`, `ToggleGroup`, `ChipInput`, `IconPicker`, `ColorPicker`, `Button`, `ScrollableList`.

**Interaction rules:**
- Tapping the FAB, a `TransactionRow`, a `RuleRow`, or a `CategoryCard` sets `uiStore.activeSheet = { type, mode: 'create'|'edit', targetId }`. `SheetHost` renders the matching sheet.
- Screens/rows are **presentational + store-bound only** — never call services or repositories directly.
- Sheets submit to the relevant **Service**; the store's action wraps that call and updates local state on success.
- **`ScrollableList`** is a fixed-height, `overflow-y: auto` container wrapping `UpcomingSection`, `CompletedSection`, and the Rules list — so the page header and balance card stay pinned while long lists scroll independently. Plain scroll, not virtualized; revisit with `react-window` only if list sizes grow well beyond a typical month's/ruleset's item count.
- **`SummaryCard`** (Income/Expense, used on both Cashflow and Annual Summary): **Actual is the large/primary figure; Planned is the small subtext** — inverted from the source PDF per your instruction.

---

## 5. State → Service → Repository → Sync Flow

```mermaid
graph LR
  Screens["Screens & Sheets (React)"] --> Stores["Zustand Stores"]
  Stores --> Services["Service Layer"]
  Services --> LocalRepo["Local Repository (Dexie) — synchronous, awaited"]
  Services --> Outbox["syncOutbox (Dexie table) — event enqueued after local write"]
  Outbox --> SyncService["SyncService — background, drains FIFO, retry/backoff"]
  SyncService --> RemoteRepo["Remote Repository (Firestore) — async"]
```

- **Stores**: UI-bound state only (current month's data, loading/error, active tab/sheet). No persistence logic, no business rules.
- **Services**: own business logic — rule materialization (2.5), balance/aggregation math, validation. Depend only on repository **interfaces**.
- **Local write path is synchronous**: a Service calls `LocalRepository.save()`, awaits it, the store updates — the UI reflects the change immediately, online or offline.
- **Remote write path is queue-based** (built in F1c/F2, 2026-12-23): every repository write also queues an entry in `syncOutbox` **in the same Dexie transaction**, so nothing is saved without being queued. An entry is a **pointer**, `{ entityType, entityId, op, createdAt, attempts }`, not the record: a record has at most one waiting entry (a newer change replaces it), so several edits upload once. A single background `SyncService` — not the repositories themselves — drains the queue in order while the app is unlocked, signed in and online: for each entry it reads the record as it is now, encrypts the whole record with the session key (or builds a deletion marker), writes it to Firestore unless the cloud already holds a newer `changedAt`, and removes the entry; failures retry with backoff (2 s doubling to 5 min; a refusal stops until "Sync now"). A device that predates the outbox queues everything it holds once, on its first sync. Uploads need the key, so they happen only while unlocked, which is the only time the app is in use (locking reloads the page); a change made just before the lock uploads at the next unlock. The domain events (`transactionsChanged`, `rulesChanged`) stay for local derived data; they carry no record ids and are not the sync mechanism.

```ts
interface TransactionRepository {
  getByMonth(year: number, month: number): Promise<Transaction[]>;
  getByMonthRange(fromMonthKey: string, toMonthKey: string): Promise<Transaction[]>;
  getByOccurrenceMonthRange(fromMonthKey: string, toMonthKey: string): Promise<Transaction[]>;
  getById(id: string): Promise<Transaction | undefined>;
  getByRuleGroupId(ruleGroupId: string): Promise<Transaction[]>;   // a rule's recorded months
  save(tx: Transaction): Promise<void>;
  delete(id: string): Promise<void>;
}

interface RuleRepository {
  getGroups(): Promise<RuleGroup[]>;
  getGroup(id: string): Promise<RuleGroup | undefined>;
  getVersions(ruleGroupId: string): Promise<RuleVersion[]>;        // ordered by version number
  getAllVersions(): Promise<RuleVersion[]>;
  getVersion(id: string): Promise<RuleVersion | undefined>;
  /** One database transaction. Throws RuleConflictError, writing nothing, if the group's revision moved. */
  commit(change: RuleChangeSet): Promise<void>;
}

interface RuleChangeSet {
  expectedRevision?: number;     // the revision the plan was made from; absent when creating
  group?: RuleGroup;             // written with revision + 1
  versions?: RuleVersion[];      // new versions, and existing ones with a new end date or state
  deleteGroupId?: string;        // removes the group and all its versions
  transactions?: Transaction[];  // the rule's months: a completed month and the months it skips (§2.5 M4)
}
// MetadataRepository follows the plain read/write shape.
```

Rules are written only through `commit` (§2.4 V9). The encrypting repository encrypts every record **before** opening the database transaction, because the browser closes an IndexedDB transaction that waits on Web Crypto. Inside the transaction it re-reads the group's `revision`, a clear column, and writes everything or nothing.

---

## 6. Persistence

### 6.1 Dexie schema (v1 → v5)

```ts
db.version(1).stores({
  transactions: 'id, monthKey, year, ruleId, ruleGroupId, categoryId, statusKind, updatedAt',
  rules: 'id, ruleGroupId, status, categoryId, effectiveFrom, updatedAt',
  metadataGroups: 'id, key, updatedAt',
  syncOutbox: '++localSeq, entityType, entityId, op, createdAt',
  monthCacheMeta: 'monthKey, lastAccessedAt',
});

// v2 — additive only
db.version(2).stores({
  fySummaries: 'fyStartYear, updatedAt',   // derived FY summary documents (§7); figures in cipherPayload
});

// v3 — leaf-only Master Data (§2.2): index the sub-category, not the category.
// Index change only; v1 started from a clean database, so no data upgrade.
db.version(3).stores({
  transactions: 'id, monthKey, year, ruleId, ruleGroupId, subCategoryId, statusKind, updatedAt',
  rules: 'id, ruleGroupId, status, subCategoryId, effectiveFrom, updatedAt',
});

// v4 — rule occurrences are claimed by identity (§2.5). Index addition only.
db.version(4).stores({
  transactions: 'id, monthKey, year, ruleId, ruleGroupId, occurrenceMonthKey, subCategoryId, statusKind, updatedAt',
});

// v5 — a rule becomes a group plus versions (§2.4). The old `rules` table is dropped. The app
// starts from a clean database (no data upgrade), so existing site data is cleared once.
db.version(5).stores({
  rules: null,
  ruleGroups: 'id, status, updatedAt',
  ruleVersions: 'id, ruleGroupId, [ruleGroupId+version], state, startDate',
});
```

### 6.2 Firestore shape (planned — §10)

End-to-end encrypted: under `/users/{uid}`, one document per transaction (`transactions/{id}`), per rule group with all its versions (`rules/{ruleGroupId}`) and per Master Data group (`metadata/{groupId}`). Each holds only `{ id, changedAt, syncedAt, deleted, schemaVersion, cipherPayload, iv }`. FY summaries are never synced. Conflicts: the change made latest (`changedAt`) wins (§10).

### 6.3 Data lifecycle & cache eviction (future — Firestore era)

Firestore is the system of record; Dexie is a **working-set cache scoped to the current fiscal year (Apr–Mar)**, purely to bound local storage. Nothing is ever lost — eviction only ever removes data that is already durably in Firestore.

- **Retention rule**: local Dexie holds transactions for the current FY only — from that FY's April through whatever months have data (including months already ahead of "today," e.g. a Dec 2026 transaction materialized in Sep 2026 stays local, since it's within the same FY). Example: on 24 Sep 2026, Dexie holds Apr 2026 – Mar 2027 transaction data; nothing from FY2025-26 or earlier.
- **FY rollover**: the first time the app runs after the real-world date crosses into a new FY (e.g. 1 Apr 2027), a sweep purges every transaction whose `monthKey` falls outside the new current FY. Local storage then holds only Apr 2027 onward, starting the cycle again.
- **Navigating to a prior-FY month**: fetched from Firestore on demand and cached in Dexie for a smooth session (fast re-visits, works if you flip back and forth), but it's transient — the next FY-rollover sweep purges it again like any other out-of-FY data. It is never re-pushed to Firestore (it came from there).
- **Every write** goes through the outbox (§5) regardless of which FY it belongs to, so Firestore always converges even if the affected month gets evicted locally moments later.
- Rules and Master Data are **never evicted** — small, and needed globally for materialization/dropdowns regardless of which month or FY is open.
- `monthCacheMeta` (`monthKey, lastAccessedAt`) still exists mainly to know *which* months are currently cached (so the UI can decide "fetch from Firestore" vs "read local") — the sweep's actual trigger is the FY boundary, not `lastAccessedAt` age.

---

## 7. Annual Summary Screen (new — FY Apr–Mar)

Confirmed. Added as a 4th bottom-nav tab. Content, modeled on the Cashflow screen's visual language:

- **`FiscalYearSelector`** — `‹ FY 2026–27 ›`, April-to-March range.
- **Definitions** — *Planned* = sum of `plannedAmount` over computed rule occurrences, saved planned transactions and completed transactions. A transaction completed with no prior plan contributes 0. *Committed* = sum of `actualAmount` over completed (`statusKind: 'actual'`) transactions only. Committed can therefore **exceed** planned (overspend, or unplanned spending). *Net* = income − expense, for each. The Cashflow cards use the same meaning: headline = committed, "Planned" subtext = planned. Projected balance counts each row's actual amount once completed, otherwise its planned amount.
- **`AnnualTotalsCard`** — Income / Expense / Net rows, each with planned and committed, for the whole FY.
- **`MonthlyBreakdownTable`** — one row per month Apr…Mar plus an FY total row; planned and committed for income, expense and net. Current month highlighted; tapping a row opens that month on Cashflow.
- **`CategoryBreakdownTable`** — one row per top-level category (`MetadataGroup` with `key: 'category'`, archived ones included), split into Income and Expense sections with section totals; planned, committed and share-of-section %. Each category's figures are the sum of its sub-categories (derived parent). Ordered by planned descending; zero rows hidden; ids that resolve to nothing roll up into "Uncategorised".

Behaviour is specified in `features/annual-summary.feature`.

**Data layer — persisted, event-driven summary document**: the screen reads one `FiscalYearSummary` document per FY from `fySummaries` (encrypted like transactions, §8.1). The document holds 12 months × {income, expense} × {planned, committed}, plus per-type totals keyed by `subCategoryId`. Rolling sub-categories up to their category, and resolving names, icons and colours, happens at render. A leaf never changes parent, so this roll-up is stable, Master Data edits show without a recompute, and unknown ids roll into "Uncategorised".

- `TransactionService`/`RuleService` emit a domain event (`services/domainEvents.ts`) after every successful write. The emit is **awaited**, so a write resolves only once the summary is current.
- `FiscalYearSummaryService` handles those events. A transaction write recomputes the FY of the old and new date, plus the FY of a rule occurrence's month when the write adds or removes its claim (create/delete, §2.5). A rule write (create/revise/status/delete) recomputes every stored FY plus the current FY, because a rule can shift occurrences in any year.
- Recompute = `BalanceService.buildAnnualSummary(fy)`: one read of the rule groups and versions, one `getByMonthRange` over the FY, 12 × `computeVirtualPlannedTransactions` merged with stored rows (`mergeStoredWithVirtual`, shared with Cashflow), then the pure `summarizeFiscalYear`.
- A missing document is built on first read. Documents are derived data and never enter `syncOutbox`; each device rebuilds its own. Prior-FY data comes from local storage only in v1 (the Firestore fetch in §6.3 is future work).

---

## 8. Local Authentication & Encryption at Rest

Per your instruction: the local key both **gates** the app and **encrypts** the Dexie data, using an **alphanumeric passphrase**. Google-account login is a later phase, layered on top without disturbing this.

### 8.1 What's encrypted vs. what stays queryable

Dexie/IndexedDB can't query ciphertext, so encryption is **field-level**, not whole-record: fields the app needs to index or filter by stay in the clear; the sensitive payload is encrypted as one blob per record.

| Entity | Encrypted (`cipherPayload`) | Clear (stays indexed) |
|---|---|---|
| `Transaction` | `title`, `plannedAmount`, `actualAmount`, `notes`, `instrumentId`, `payments` | `id`, `monthKey`, `year`, `subCategoryId`, `statusKind`, `ruleId`, `ruleGroupId`, `occurrenceMonthKey`, `updatedAt` |
| `RuleGroup` | `name`, `type`, `createdAt` | `id`, `subCategoryId`, `status`, `startsOn`, `endsOn`, `revision`, `updatedAt` |
| `RuleVersion` | `amount`, `instrumentId`, `repeats`, `dayOfMonth`, `monthOfYear`, `createdAt` | `id`, `ruleGroupId`, `version`, `state`, `startDate`, `endDate` |
| `MetadataGroup`/`MetadataItem` | — none | everything — labels only. Instruments hold a nickname + last 4 digits, never a full card/account number (§2.2) |

**Trade-off, explicitly flagged**: anyone with direct IndexedDB access can still see *which categories* you transacted in, *when*, and *how many* transactions — but not titles, amounts, or notes. Full-record encryption would hide categories/dates too, but would also make month/status queries impossible without decrypting the entire table on every read. This is the standard practical middle ground for an encrypted local-first app; flag it if you want full-record encryption instead (bigger change: every list query becomes decrypt-then-filter in memory).

### 8.2 Key derivation & unlock flow

- **First run**: user sets a passphrase of at least 12 characters (a hint rates it Weak / Fair / Strong). Generate a random 16-byte salt. One PBKDF2-SHA256 run at 600,000 iterations (current OWASP guidance; Build F1a, 2026-11-13) gives a master secret, and HKDF-SHA256 splits it into two independent values (Web Crypto `SubtleCrypto`); the passphrase (normalized to Unicode NFKC, so every keyboard gives the same bytes) is never stored. The profile — `{ kdf: 'PBKDF2-SHA256', iterations, salt, verificationHash }` (`models/KeyProfile`) — is stored, and unlock always derives with the stored values, so the count can rise later for new profiles:
  - `verificationHash` — stored locally, used only to check a re-entered passphrase is correct.
  - `dataKey` — an AES-GCM 256 key, held **only in memory** for the session (module-level, not in Zustand/devtools-visible state), used by the repository decorators (8.3). Re-derived from the passphrase on every unlock; never persisted anywhere.
- **Every subsequent app open**: `UnlockScreen` prompts for the passphrase; `CryptoService` re-derives `verificationHash` and compares; on match, derives and holds `dataKey`, sets `authStore.isUnlocked = true`. A profile without the stored settings (saved before F1a) isn't migrated: the screen asks to clear the site's data.
- **Auto-lock**: after 5 minutes in the background (checked on return) or 10 minutes without a tap, key press or scroll, `AuthService.lock()` reloads the page, which drops the key, every decrypted store and any open sheet (`services/AutoLock`).
- **Accepted risk**: there is no recovery path — a lost passphrase means the encrypted data is unrecoverable. With end-to-end encrypted sync (§10) the cloud copy protects against losing a device, not against forgetting the passphrase.

### 8.3 Where this lives in the architecture

Encryption is implemented as a **repository decorator**, so it's invisible above the repository layer — Services still just see a `TransactionRepository`/`RuleRepository` interface:

```
EncryptingTransactionRepository implements TransactionRepository
  wraps → DexieTransactionRepository
  save(tx):    split clear/sensitive fields → encrypt sensitive blob with dataKey → inner.save(record)
  getByMonth(): inner.getByMonth() → decrypt each record's cipherPayload → return full Transaction[]
```

```mermaid
graph LR
  Services --> EncRepo["EncryptingTransactionRepository"]
  EncRepo --> RawRepo["DexieTransactionRepository (raw CRUD)"]
  EncRepo -.uses.-> Crypto["CryptoService (holds session dataKey)"]
```

New pieces added to §3's folder structure:
- `services/CryptoService.ts` — key derivation, encrypt/decrypt primitives
- `services/AuthService.ts` — first-run setup, unlock/verify, lock
- `stores/authStore.ts` — `{ isUnlocked, hasPassphraseSet }` only — never the key itself
- `screens/Auth/UnlockScreen.tsx` — first-run "set passphrase" form / returning "enter passphrase" form
- `repositories/dexie/encrypting/` — `EncryptingTransactionRepository.ts`, `EncryptingRuleRepository.ts` (MetadataRepository stays unwrapped — nothing to encrypt)
- `App` renders `UnlockScreen` **or** `AppShell`, gated on `authStore.isUnlocked` — nothing else mounts until unlocked.

### 8.4 Dexie schema addition

```ts
db.version(1).stores({
  // ...existing tables (§6.1)...
  authConfig: 'id',   // single record: { id: 'default', kdf, iterations, salt, verificationHash }
});
```

### 8.5 Sign-in and the account (decided 2026-11-09; built in F1b, 2026-11-21)

Firebase Auth gates the **Firestore sync boundary**: the `uid` partitions the cloud data (`/users/{uid}/…`) and the security rules allow only its owner. The passphrase stays: it derives the key that encrypts everything before it leaves the device (§10), so signing in decides *whose* data it is and the passphrase decides who can *read* it.

- **Sign-in comes first and is required.** There is no signed-out mode. A device with no local profile offers only "Continue with Google" (a popup started by a tap). The sign-in buttons are a list (`SIGN_IN_PROVIDERS`), and `IdentityService.signIn` takes a provider id, so Microsoft or an email link can join later (F1d) without touching the rules, the profile or the passphrase flow. The `uid` is the only identity; the email is shown on screen and never used as a key. Different providers give different uids unless the accounts are linked.
- **New account, first device**: sign in → the passphrase set-up of §8.2 → the key profile `{ kdf, iterations, salt, verificationHash }` is uploaded to `/users/{uid}` → saved locally together with the `uid` → unlocked. The upload comes first: if it fails nothing is saved and the key is dropped. Nothing else is uploaded; the passphrase and the key never leave memory.
- **Existing account, new device**: sign in → the cloud profile is found → "Enter the passphrase you set on your other device." → the same derivation from the cloud profile → profile saved locally with the `uid` → unlocked.
- **Every later open**: the passphrase alone, from the local profile. No network and no Firebase code are needed (it is loaded on demand, only when a device has no linked profile).
- **Wrong account**: "Signed in as … · Use a different account" signs out and returns to sign-in.
- **Race**: the rules allow only create and read on the profile (`firestore.rules`), so two devices setting up at once keep the first one's settings; the loser re-reads, finds them and moves to the second-device step.
- **Old devices**: a local profile without a `uid` is `outdated`; the device is told to clear its site data (clean-database policy).
- **Tests** can't sign in to Google: the `--mode e2e` build swaps in `fakeIdentity` (a fixed test account whose "cloud" lives in browser storage). It is chosen by a build-time constant in `services/identity/index.ts`, so no other build contains it (checked by grepping the output).
- **Content Security Policy**: besides the app's own files, `script-src` allows `apis.google.com`, `connect-src` allows `*.googleapis.com` and the project's auth domain, and `frame-src` allows the auth domain (the sign-in frame). The auth domain comes from the build's Firebase config.

---

## 9. Open Questions

None outstanding.

1. ~~Chain-breaking fields: `name`, `subCategoryId`, `type`.~~ Superseded on 2026-11-08: name, type and sub-category can't be changed at all (§2.4 G2).
2. ✅ Annual Summary layout confirmed as proposed.
3. ✅ No separate outbox-pruning concern — `syncOutbox` entries are deleted immediately on successful push (§5); eviction (§6.3) is entirely FY-boundary driven, not age-based.
4. ✅ Local login confirmed as gate + encrypt-at-rest, alphanumeric passphrase (§8).
5. ✅ Master Data (2026-10-01): status is fixed in code (no labels); transactions/rules store the sub-category and optional instrument only, with parents derived; archive-never-delete once used; type is independent of category; payment modes are fixed and system-defined, with user-managed instruments; payment info is descriptive only (no balances) in v1; no custom groups.
6. ✅ Recurring rules redesigned (2026-11-08, §2.4–2.5), after manual testing found version selection broken: a group with a stored status and a derived Inactive; fixed name, type and sub-category; exclusive version date ranges; replaced versions; the earliest start after the last recorded month; each month follows the newest applicable version; all-or-nothing saves. Built as **Build A**.
7. ✅ **Build B1**, skipped months (§2.4 G3, §2.5 M4), and ✅ **Build B2**, paying one transaction with several instruments (§2.3 payments), built 2026-11-08.
8. ✅ **Cloud sync planned** (2026-11-09, §10): Firebase with Google sign-in, end-to-end encrypted, Firebase first, separate dev and prod projects, the change made latest wins; builds F1–F4, then releases and migrations (v1.0.0).

---

## 10. Cloud sync with Firebase (planned 2026-11-09)

Decided with Sony: **end-to-end encrypted**, **Firebase first** (before the release pipeline), **separate dev and prod projects**, and **the change made latest wins**.

**Shape**
- Firebase Auth with Google sign-in identifies the user; Firestore holds everything under `/users/{uid}`, readable and writable by its owner only.
- `/users/{uid}` (profile): the key-derivation parameters (PBKDF2-SHA256, iterations, salt) and the verification hash, so a second device derives the same key from the same passphrase.
- Collections (§6.2): `transactions/{id}`, `rules/{ruleGroupId}` (the group with all its versions — one sync unit, as `commit` is one save), `metadata/{groupId}`. Every document is `{ id, changedAt, syncedAt, deleted, schemaVersion, cipherPayload, iv }`: Google sees ids and timestamps, never amounts, names or categories. FY summaries are never synced; each device rebuilds its own.
- Locally, every repository write adds an outbox entry in the same Dexie transaction (§5); a deletion queues a deletion marker (`deleted: true`, no payload) that stays in the cloud so other devices learn of it.

**Sync**
- Push (F2, built 2026-12-23): `SyncService` drains the outbox while signed in, unlocked and online, sending each record's current state encrypted whole; it retries with backoff and Settings shows its state (backed up / N changes waiting / offline / refused access / sign in again). The cloud rules (`firestore.rules`) allow read, create and update of one's own three collections with only the fields above, never delete, and never an older `changedAt` over a newer one.
- Pull (F3, built 2026-12-29): after each push pass `SyncService` asks each collection for documents stored after the last `syncedAt` it saw (one cursor per collection, in `syncState`), decrypts them and merges them below the domain repositories (`EncryptingCloudMergeRepository`, one Dexie transaction, nothing re-queued). A device that holds nothing yet (new phone, cleared site data) downloads first and shows "Loading your data…" before anything else, so the starter Master Data is not created over the account's; offline, it waits with "Try again" instead of starting empty. A device that already holds data goes straight in and catches up in the background. Triggers: unlock, `online`, the app coming to the front, "Sync now", and a look every 60 seconds while it is open. **Deviation from the earlier plan:** the Firestore *lite* SDK has no live listeners, so "live" is that one-minute poll; moving to the full SDK's listeners would add weight to every load and is left until it is wanted.
- Conflicts: per record, the change made latest wins, compared by `changedAt` (the device's clock when the change was made; phones keep time automatically). `syncMeta` keeps each record's last change time on this device (written with every local change and every applied cloud change; a deletion keeps its entry), and an incoming change applies only if it is later; a tie keeps this device's copy, which is also how a device ignores its own uploads coming back. Applying a change drops any upload still waiting for that record. A deletion is a change like any other. For a rule, the whole group with its versions is one record, replaced as a whole (a recorded month points at its rule by group and month, not at a version, so no version needs to survive). When changes arrive, the stores reload and the app says "Updated from another device".
- After a pull the stored FY summaries are cleared and rebuilt on demand (they are derived, never synced).

**Sign-in and the key profile (F1b, done 2026-11-21)**: see §8.5. Cloud rules for F1b are in `firestore.rules` (read and create of one's own profile only; published by hand in the Firebase console); F4 hardens them and adds the data collections.

**Before any data leaves the device (F1a, done 2026-11-13)**: PBKDF2 iterations 210,000 → 600,000 with the parameters stored (changing them later would mean re-encrypting the cloud copy); passphrase of at least 12 characters with a strength hint; auto-lock after 5 minutes in the background or 10 idle; a Content Security Policy, injected into builds as a meta tag (the dev server has none: its hot reload uses inline scripts), allowing only the app's own files — F1b adds the Firebase origins.

**Environments**: `fino-planner-dev` (wipeable — tests, e2e and trial use) and `fino-planner-prod` (real data). Until the migration framework exists, only dev holds data: a schema change can still be handled by wiping it. Prod opens with v1.0.0. Both on the free Spark plan; hosting stays on GitHub Pages. Config: `.env` holds the dev project's web config (dev server, tests, e2e and every build before v1.0.0); `.env.prod` holds prod's (created 2026-11-10) and is loaded only by `vite build --mode prod`. Both are committed: a Firebase web config is public by design. Analytics is never loaded, so the prod project's `measurementId` is left out.

**Builds**
1. **F1 — Sign-in and groundwork**: the security items above, outbox entries and deletion markers in every repository write, the two Firebase projects, Google sign-in, the key profile and second-device set-up.
2. **F2 — Push**: `SyncService`, retry and backoff, online/offline handling, sync-status indicator.
3. ✅ **F3 — Pull and merge** (2026-12-29): first download, one-minute catch-up, latest-change-wins, rule groups, summary rebuild.
4. **F4 — Hardening**: Firestore security rules, tests against the Firebase emulator, a two-device e2e scenario.
5. **Then**: the release pipeline, the migration framework, encrypted backup/export, v1.0.0, and prod.

**Releases and data migration (after F4)**
- CI runs the unit tests and the e2e suite — including Playwright's WebKit on Linux, closing the Safari gap — on every push; tagged releases (`v1.0.0`, `v1.1.0`, …) deploy to GitHub Pages. The app shows its version and offers "New version available — reload".
- Data migrations, from v1.0.0 on: database layout changes run when the database opens; changes to encrypted data run right after unlock (they need the key) — ordered, safe to repeat, each after an automatic backup. The app refuses data newer than itself. Cloud documents carry `schemaVersion`, and a `minAppVersion` setting stops older app versions writing old shapes.
- Rollback is redeploying the previous tag, with a backup restore if data was already migrated. Each release keeps a sample database that the e2e suite upgrades and checks.
- The clean-database policy ("clear site data, no migrations") ends with v1.0.0.

---

*Design validated. Proceeding to scaffold.*
