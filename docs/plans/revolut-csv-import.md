# Plan — Revolut Invest import (CSV statement)

Status: **implemented** (2026-12-02, branch `feat/revolut-csv-import`). Deviations from the plan: cash flows are re-derived from the whole ledger (`cashFlowsSince` = first ledger day), so `mergeCashFlows` needed no `until`; the file window has a ±1 s margin (see AGENTS.md); all positions are valued in EUR (PRU at each buy's FX rate), so `ExternalHolding` got no `currency`.

## Goal
Import the Revolut **stocks account statement (CSV)** into an account of the app: positions
with PRU, cash, deposits / withdrawals / dividends. **Importing a new CSV updates the data, never
duplicates it**, whether it is the same file again, a longer one, or an overlapping period.

Revolut current/savings accounts stay on Enable Banking (already supported). Crypto statement and
current-account CSV are possible follow-ups (end of this file).

No network is involved in the import itself, so it also works on **web / Electron**.

## Source format
Revolut app → **Invest → More → Documents → Stocks → (account) → Account statement → CSV →
Period: All time**. Header (matched **by name**, not position):

```
Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate
2023-09-22T13:30:10.514Z,O,BUY - MARKET,1.63453043,$52.07,$85.11,USD,1.0665
2019-12-13T08:40:00.835101Z,MSFT,DIVIDEND,,,$0.08,USD,1.1179
2025-09-08T07:29:03.333Z,MSFT,BUY - MARKET,"0,76672417",€26.09,€20,EUR,1
2026-04-30T18:09:25.963946Z,,STOCKS PROMOTION REWARD,,,USD 3,USD,1.1752
```

Quirks to handle (all seen in real exports):
- Money as `$52.07`, `-$30.93`, `€20`, `USD 3`, possibly thousands separators.
- Decimal comma in quoted fields (`"0,76672417"`).
- Timestamps with 3 or 6 fractional digits.
- **No ISIN**, only the ticker; no account id; one file can mix USD and EUR rows.
- `FX Rate` = units of the row currency per EUR (`EUR` rows have 1) → `eur = amount / fxRate`.
  **Verify** on a real file (a USD dividend vs the EUR amount Revolut showed).

Types (from the app's own users and three open-source parsers):

| Type | Effect |
|---|---|
| `BUY - MARKET`, `BUY - LIMIT` | qty +, cash −, PRU update |
| `SELL - MARKET`, `SELL - LIMIT` | qty −, cash +, PRU unchanged |
| `STOCK SPLIT` | qty += row quantity (to verify on fixtures: added shares vs new total), cost unchanged |
| `DIVIDEND` | cash +, cash flow `dividend` |
| `DIVIDEND TAX (CORRECTION)` | cash ± (sign as given) |
| `CASH TOP-UP` | cash +, cash flow `deposit` |
| `CASH WITHDRAWAL` | cash −, cash flow `withdrawal` |
| `CUSTODY FEE` | cash − |
| `STOCKS PROMOTION REWARD` | cash + (not a deposit) |
| `TRANSFER FROM REVOLUT … TO REVOLUT SECURITIES EUROPE UAB` | entity migration: **no-op** on qty and cash (the original buys are in the file) |
| anything else | **skipped**, counted, shown in the preview, logged — never guessed |

## Data model
New persisted entity in `types.ts`, the source of truth for the account:

```ts
export interface InvestmentOp {
  id: string;
  accountId: string;
  /** Fingerprint of the source row — dedup key (see below). */
  externalId: string;
  /** ISO timestamp as in the file (normalised to milliseconds, UTC). */
  timestamp: string;
  kind: 'buy' | 'sell' | 'split' | 'dividend' | 'dividend_tax' | 'deposit' | 'withdrawal'
      | 'fee' | 'reward' | 'transfer';
  ticker?: string;
  quantity?: number;
  price?: number;
  /** Signed amount in `currency` (cash effect). */
  amount: number;
  currency: Currency;
  fxRate?: number;
  source: 'revolut-csv';
}
```
- `store.investmentOps`, with `mergeInvestmentOps(accountId, ops, window)`; included in
  `exportData()` / `importData()` / `resetAll()`, deleted with the account (same treatment as
  `cashFlows`). Mirror `AppData` in `demo/generate-demo-data.mjs` (empty array at least).
- The holdings, cash and cash flows of the account are **derived** from the ledger after every
  import, never edited incrementally → re-deriving twice gives the same result.

## No-duplicate guarantee (the core of this feature)
Two independent mechanisms, so one failing doesn't create duplicates:

1. **Row fingerprint** — `externalId = 'rv:' + [timestamp_ms, type, ticker, quantity,
   totalAmount, currency].join('|')` (plain string, no hashing needed), numbers canonicalised after parsing (so `0,7667` and
   `0.7667` match). Two strictly identical rows in one file get `#1`, `#2`… (occurrence index).
   Identical rows share the same timestamp, so any export covering that instant contains all of
   them → the indexes are stable across exports.
2. **Window replacement** — a file is authoritative on `[first row timestamp, last row
   timestamp]`. `mergeInvestmentOps` removes the account's existing ops **inside that window** and
   inserts the file's ops; ops outside the window are kept. Consequences:
   - same file twice → identical state;
   - Jan–Jun then Apr–Dec → union, overlap not doubled;
   - an "All time" file later → replaces everything;
   - a row that disappeared on Revolut's side (cancelled order) → removed;
   - Revolut changes its format (precision, number style) → fingerprints differ, but the window
     replacement still drops the old rows → no duplicates.
   - A file older than the stored data only rewrites its own window.
3. The same rule for cash flows: extend `mergeCashFlows(accountId, flows, since)` with an optional
   `until` (backward compatible: absent = open-ended, current behaviour) and call it with the
   file's window. Cash-flow `externalId` = the op fingerprint.
4. **Holdings** are rebuilt from the full ledger and written **in place** (see shared change
   below), so classification, retry cooldown and user edits on a line survive a re-import.

Tests must prove each bullet (see Tests).

## Derivation (`src/lib/imports/revolutCsv.ts`, pure)
- `parseRevolutCsv(text) → { ops, skipped: {type, count}[], window, errors }` — CSV parsing with
  quotes, header mapping by name, unknown header set → explicit error (`errors.rv_format_inconnu`).
- `replayLedger(ops) → { positions: { ticker, currency, quantity, pru }[], cash: Record<Currency, number> }`,
  chronological; a position whose quantity reaches ~0 (1e-8) is closed; a sell below the held
  quantity is reported (incomplete history → advise an "All time" export).
- PRU = cumulated buy cost / quantity (French "prix moyen pondéré"), sells don't change it.
- Cash = Σ cash effects per currency, converted to EUR with `fx.ts` at import time for
  `cashBalance`; a negative result → warning (missing history).
- Holdings: `symbol` = ticker resolved to a Yahoo symbol (`searchYahooSymbol`, prefer a quote
  matching the row currency; cache the result on the holding; unresolved → `priceSource: 'manual'`
  with the last trade price and a warning), `currency` = row currency, `priceSource: 'yahoo'`,
  `buyPrice` = PRU. The existing price refresh then values them; classification uses Yahoo.

## Shared change (benefits Bourso / Fortuneo too)
`persistExternalAccounts` currently **deletes and recreates** every holding on each sync, which
drops `sectorWeights` / `countryWeights` / `topHoldings` / `classificationRetryAfter` until the next
classification. Change it to update in place, matching by `isin ?? symbol ?? name`, delete only the
lines that are gone; let `ExternalHolding` carry optional `currency` and `priceSource` (default
`'exchange'`, as today). The Revolut import goes through `persistExternalAccounts` with an
import-only connection, so account matching by `externalId` is shared.

## App integration
- `ConnectorProvider` += `'revolut'` (import-only: no credentials; skipped by
  `syncAllConnections`, `runConnector` throws `errors.rv_import_seulement`). Created on first
  import, label "Revolut".
- Target account: at first import, the user picks "new account" (type `cto` by default, `pea`
  selectable) or an existing Revolut-import account; its `externalId` = `revolut-csv-<uid>`.
  This supports several Revolut invest accounts without guessing from the file.
- `src/app/revolut-import.tsx`:
  1. export instructions (path above, "All time" recommended);
  2. `File.pickFileAsync({ mimeTypes: ['text/csv', 'text/comma-separated-values', 'text/plain'] })`
     (same API as `backup.tsx`);
  3. **preview before writing**: period covered, rows read, new / unchanged / removed ops,
     skipped types, resulting positions (qty, PRU) and cash, warnings;
  4. confirm → merge, derive, persist, today's snapshot (`recordSnapshot(..., 'sync')`).
- Entry points: Paramètres → Connexions ("Revolut — import CSV") and an "Importer un relevé"
  button on the detail screen of an imported account.
- Screen displays money → `useStore((s) => s.privacyMode)`. Theme: `ui.tsx` primitives, `useStyles`.
- i18n fr/en/de for every new key (`errors.rv_*`, `revolutImport.*`).

## Tests (`test/revolutCsv.test.ts`, `test/store.test.ts`)
- Parser: each money format, decimal comma, 3/6-digit timestamps, mixed currencies, unknown type
  skipped and counted, unknown header rejected, BOM / CRLF.
- Ledger vs an **independent** expectation (hand-computed PRU/cash, not the implementation).
- Split, full sell (position closed), sell with incomplete history (warning).
- Dedup: same file twice; overlapping files; identical duplicate rows (`#n`); a row removed in a
  re-export; same history re-exported with different number/timestamp formatting → no duplicate;
  older partial file after an "All time" import → only its window rewritten.
- `mergeCashFlows` with `until` + existing behaviour unchanged.
- Store: export/import round-trip with `investmentOps`, deleting the account deletes them.
- `persistExternalAccounts` in-place holdings: classification kept across a re-sync.

## Docs
README (how to export from Revolut and import), AGENTS.md section "Revolut CSV import" (format,
type table, FX convention, the two-mechanism dedup rule and why the window replacement must stay).

## Follow-ups (not in this plan)
- **History backfill**: rebuild past daily values from the ledger + Yahoo daily closes, writing
  snapshots only on days that have none.
- Crypto statement CSV, current-account CSV (for users without Enable Banking).
