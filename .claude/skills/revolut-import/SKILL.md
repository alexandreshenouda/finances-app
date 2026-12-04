---
name: revolut-import
description: "Revolut imports of finances-app. Use before editing src/lib/imports/revolut.ts, src/lib/imports/revolutConsolidated.ts, src/app/revolut-import.tsx or their tests - Revolut Invest account statement CSV (ledger, InvestmentOp, opFingerprint, window replacement, replayLedger) and the localized consolidated statement (Releve consolide)."
---

# Revolut CSV imports

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Revolut Invest: CSV statement import (`src/lib/imports/revolut.ts`, `src/app/revolut-import.tsx`)
Revolut has no personal API for investment accounts (old reverse-engineered clients are dead and
get accounts flagged), so positions come from the **account statement CSV** (Invest → More →
Documents → Stocks → Account statement → CSV). Fortuneo, by contrast, has a live connector (see
`connector-fortuneo` skill).
- **Format**: `Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate`, columns
  matched **by name**. Money appears as `$52.07`, `-$30.93`, `€20`, `USD 3`; quantities may use a
  decimal comma (`"0,766"`); timestamps have 3 or 6 fractional digits (normalised to ms *without*
  `Date`, Hermes doesn't parse µs). **No ISIN, no account id.** `FX Rate` = units of the row
  currency per 1 € → `eur = amount / fxRate` (checked against EURUSD history).
- **Types** (`revolutKind`): `BUY/SELL - MARKET|LIMIT|STOP`, `STOCK SPLIT` (quantity = shares
  *added*, cost unchanged), `DIVIDEND`, `DIVIDEND TAX (CORRECTION)`, `CASH TOP-UP`,
  `CASH WITHDRAWAL`, `CUSTODY FEE`, `STOCKS PROMOTION REWARD`, `TRANSFER FROM REVOLUT …` (entity
  migration: no-op). Anything else is **skipped and shown in the preview, never guessed**. The
  cash sign is derived from the type (`cashEffect`), not from the file (buys are positive there).
- **Ledger = source of truth**: rows become `InvestmentOp`s in `store.investmentOps` (exported,
  imported, reset, deleted with the account). After every import the whole account is rebuilt from
  the ledger (`replayLedger` → `buildRevolutAccount` → `persistExternalAccounts`): PRU = weighted
  average cost **in € at each buy's FX rate** (sells don't change it), cash per currency (negative
  → clamped to 0 + warning: incomplete statement), deposits / withdrawals / dividends as cash flows
  with `cashFlowsSince` = first ledger day (the ledger is complete, so stale imported flows go).
- **No duplicates — two independent mechanisms, keep both**:
  1. `externalId` = `opFingerprint` (timestamp|type|ticker|qty|amount|currency, numbers
     canonicalised), `#n` for strictly identical rows (they share a timestamp, so every export
     holding one holds all → stable numbering);
  2. **window replacement**: `mergeInvestmentOps` replaces the account's ops inside the file's
     window `[first; last] ± 1 s` (`fileWindow`). The margin matters: an export that rounds times
     moves edge rows by < 1 s, and without it the old edge row survives next to the new one (a test
     covers it). Ops outside the window are kept, so overlapping / partial files merge.
- Holdings: `symbol` = ticker, `priceSource: 'yahoo'`, `sourceKey: 'revolut:<ticker>'`,
  `priceIsEstimate` (the last trade price is only a fallback; a refreshed Yahoo price on the
  existing line is kept). Connection provider `revolut` is **import-only**
  (`IMPORT_ONLY_PROVIDERS`: skipped by `syncAllConnections`, `syncConnection` throws). Each import
  targets a chosen account (`revolut-csv-<uid>` externalId), so several Revolut accounts work.
- The screen works on web too (`<input type=file>`; `File.pickFileAsync` on native).
- **Two Revolut files, one screen** (`parseRevolutFile` dispatches): the stock statement's headers
  are English whatever the app language (as other open-source parsers note); the *consolidated
  statement* (« Relevé consolidé ») is localized and has no stock transactions (its « Investment
  Services » section only summarises). `isConsolidatedStatement` spots it (`---------` separators +
  an `Investment Services` section title); `parseRevolutCsv` alone still throws
  `errors.rv_releve_consolide` for it. Don't add guessed localized labels: only labels seen in a
  real export (French verified 2026-12; English ones in `revolutConsolidated.ts` are unverified).

## Revolut consolidated statement (`src/lib/imports/revolutConsolidated.ts`)
- Sections `<Product> Récapitulatifs` / `<Product> Relevés de transactions` (`Summaries` /
  `Transaction statements`), split by `---------` rows; an account block starts with a one-cell row
  `<title> (<ISO currency>)`. Products: `Comptes courants` → `courant`, `Fonds monétaires flexibles`
  → `livret`; any other product is listed in `skippedProducts` (warning), never guessed, and dated
  rows of `Investment Services` are counted (`investmentRows`) to say they are not imported.
- Read per account: closing balance (`Solde de clôture`: € cell then native cell), joint-account
  share (first `Responsabilité`, → `ownershipPct`), fund ISIN, end-of-day balance history from the
  **first** `Solde` column (the € one for foreign-currency accounts), and the fund's net interest
  (`Rendement net distribué et retiré` → `interest` cash flows with the ISIN). Dates are localized
  (`1 janv. 2026`, `parseStatementDate`), amounts `4 914,73€` / `90,00 CHF` go through `parseNumber`.
- No duplicates: account `externalId` = `revolut-conso:<product>:<title>`; one snapshot per day
  (`recordSnapshot` overwrites the day); interest merged with `mergeCashFlows(…, since, until)`
  over the table's date range (`until` exists for this: an older file must not purge later flows);
  `Account.importedThrough` = last day of the newest imported statement — an older statement adds
  history but doesn't replace `cashBalance`. User edits (name, type, `ownershipPct`) are kept.
- Currencies the app doesn't handle (GBP, EGP…) are kept in € (`closingEur`). Current accounts are
  unticked by default when an Enable Banking connection exists (they'd be counted twice), as are
  accounts with no balance and no transaction (`defaultSelection`).
