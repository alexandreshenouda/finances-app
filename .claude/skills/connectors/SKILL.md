---
name: connectors
description: "Shared connector and network plumbing of finances-app. Use before adding or changing any bank/broker connector or import, persistExternalAccounts / holdingMatchKey, ExternalAccount, merging a manual account into a synced one (src/lib/accountMerge.ts, account-merge.tsx, store.mergeAccounts), cash flows (src/lib/cashflows.ts, mergeCashFlows, netContributions, dividendSummary, peaCeilingStatus, AccountFlows, peaDeposits), or the debug log and its anonymisation (src/lib/debugLog.ts, tracedFetch, src/lib/logAnonymize.ts, redactUrl, SECRET_PARAMS, NAME_KEYS / ACCOUNT_KEYS)."
---

# Connectors: common rules, cash flows, debug log

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Checklist for a new connector or import
Provider-specific notes live in `connector-traderepublic`, `connector-fortuneo`,
`connector-boursobank` and `revolut-import`; this list is what they all share.
- Registry in `src/lib/connectors/index.ts`: login needing a code / app approval →
  `INTERACTIVE_PROVIDERS` (`runConnector` throws a "login required" `errors.*` message such as
  `errors.ft_sms_requis`, and the Connexions screen offers "Reconnecter"); file import → `IMPORT_ONLY_PROVIDERS` (skipped by
  `syncAllConnections`).
- Stable literal `externalId` per account (and `sourceKey` per line where the ISIN may be missing)
  so `persistExternalAccounts` updates in place instead of duplicating.
- A detail call that fails → leave that account **out** of the result with a warning: emitting
  it with no holdings deletes its stored lines.
- Never value a line at 0 because a price is missing: skip it with a warning or mark
  `priceIsEstimate`.
- Every request through `tracedFetch('<tag>', …)`; any new personal field or id in a logged
  payload/URL → key or pattern in `logAnonymize.ts` / `redactUrl` + a test.
- Warnings and errors are i18n keys under `errors.*` (fr/en/de), joined with `errors.prefixe`.
- Unofficial web APIs are native-only (CORS); secrets go through `src/lib/secure.ts`, a password
  is stored only when the user ticks "remember".

## Cash flows: deposits, dividends, PEA ceiling (`src/lib/cashflows.ts`, `src/components/AccountFlows.tsx`)
- `CashFlow` (`types.ts`): `kind` `deposit` / `withdrawal` / `dividend` / `interest`, `amount` in
  EUR **always positive**, optional `isin` and `externalId`. Stored in `store.cashFlows`
  (export / import / reset / deleted with the account). `mergeCashFlows(accountId, flows)` replaces
  a flow with the same `externalId` — a resync never duplicates, and flows older than the
  connector's window are kept. With its `since` argument (connector fetched the full window) it
  also drops imported flows of that window that are gone.
- Connectors feed them through `ExternalAccount.cashFlows` / `peaDepositsEur` / `peaCeilingEur`;
  `persistExternalAccounts` writes them. Only Trade Republic does today.
- Everything is derived in `cashflows.ts` — reuse, don't re-sum in the UI:
  `netContributions()` (deposits − withdrawals on `]from; to]`; `trackedAccountIds` = accounts
  that have a deposit history — an untracked account is *unknown*, not zero),
  `dividendSummary()` (12 rolling months, per year, per ISIN, yield on cost of holdings still
  held) and `peaCeilingStatus()` (`Account.peaDeposits` vs `Account.peaCeiling ?? PEA_CEILING_EUR`).
- `Account.peaDeposits` is typed by hand in `account-form.tsx` for an unsynced PEA and overwritten
  by the connector for a synced one (the field is then hidden). Withdrawals don't lower it — that
  is the legal rule. The `pea-ceiling-*` insight uses it when known (≥ `PEA_CEILING_NEAR_RATIO`)
  and only falls back to the plan's market value when it is not.
- The Budget tab shows net contributions next to `actualSavings()` over the same window: the
  former has no market performance, the latter does. Keep both notes.
- `AccountFlows` (account detail) displays money → it carries the `privacyMode` subscription.

## Connector holdings are updated in place (`persistExternalAccounts`)
Lines are matched to the existing ones by `holdingMatchKey` (`sourceKey` → ISIN → symbol → name)
and updated **in place** (same id): classification (`sectorWeights`, `countryWeights`,
`topHoldings`, cooldown), the user's name and — for `sourceKey` lines — a hand-corrected ticker
survive a resync. Only lines gone at the provider are deleted. Don't go back to
delete-and-recreate: every sync used to wipe the Diversification data until reclassification.

## Merging a manual account into a synced one (`src/lib/accountMerge.ts`, `src/app/account-merge.tsx`)
- Only **manual → synced** (`canMergeInto`: source without `connectionId`, target with one). The
  screen opens from either account's detail (button shown when `mergeCandidates` is non-empty) and
  always treats the manual one as the source; the source account is deleted afterwards.
- **The synced account is the master.** `planAccountMerge` (pure, previewed in the UI) then
  `store.mergeAccounts` → `applyAccountMerge`:
  - snapshots: the source's are moved (`accountId` rewritten, `gain`/`cost` kept) only when dated
    **strictly before** the target's first snapshot (`syncedFrom`); later ones are dropped;
  - cash flows: same rule against the target's first flow (`flowsFrom` — connectors import flow
    history older than their first snapshot), and never a duplicate `externalId`;
  - investment ops: moved (deduped by `externalId`) only if the target keeps a ledger itself;
  - holdings of the source are deleted (the connector owns the target's lines and would delete
    moved ones at the next sync); target name / type / currency / cash / ids are kept;
  - `MERGE_FILLABLE_FIELDS` (institution, openingDate, ownershipPct, fees, peaDeposits) are
    copied only where the target has `undefined`.
- An entity that gains an `accountId` reference must be handled there too (and in `deleteAccount`).

## Debug log & network requests (`src/lib/debugLog.ts`)
- **Every HTTP request in `src/lib` goes through `tracedFetch(tag, url, init)`, never a bare
  `fetch`** — a bare call is invisible in Paramètres → Outils développeur (this is how the FRED /
  DVF / geocoding, FX, CoinGecko, Binance, Kraken, Enable Banking and Gemini calls went missing).
  With the log off it is a plain pass-through; with it on, one entry per finished request:
  method, URL, HTTP status (or the network error) and duration; non-2xx and thrown errors are
  logged at `error` level. It calls the global `fetch`, so `test/http.ts` `mockFetch` still works.
- **The log is semi-anonymised** (`src/lib/logAnonymize.ts`, `anonymizeLog`) so it can be shared:
  applied to message and detail in `logDebug*` — *before* truncation, while the JSON is whole —
  and again in `formatLogEntries` (copy / share), which also covers entries stored before the
  protection existed. It is idempotent. Two layers:
  - by JSON key: `NAME_KEYS` (owner, creditor, debtor, remittance…) → first/last letter of each
    word (`maskName`); `ACCOUNT_KEYS` (iban, accountNumber, secAccNo, uid…) → 2 first / 2 last
    characters (`maskMiddle`); a `title` is masked in the whole subtree of an operation whose
    `eventType` is not in `NON_PERSONAL_EVENT_TYPES` — unknown types are masked by default;
  - by pattern on any text (messages, URLs, non-JSON bodies): digit runs ≥ 8 (account / phone
    numbers), e-mails, IBANs, UUIDs (4 + 4 kept), the geocoding `q=` address, and the INSEE
    commune code reduced to its department. Truncated JSON falls back to patterns with every
    `title` masked.
  Amounts, dates, ISINs and security names are deliberately kept. **A connector that logs a new
  personal field must add its key or pattern there**, with a test in `test/logAnonymize.test.ts`.
- Headers and bodies are never logged (API keys, JWTs); secret query params (`key`, `signature`,
  `token`…) are masked by `redactUrl` — extend `SECRET_PARAMS` if a new API puts a secret in its URL.
- Trade Republic keeps its own hand-written logs (redacted bodies, WebSocket frames, timeline
  `trGetJson`) on bare `fetch`; don't wrap it too or every call shows twice. Don't add a `logDebug('GET …')` next to a
  `tracedFetch` either. Tags: `fx`, `immobilier` (FRED index, geocoding, DVF), `yahoo`, `justetf`,
  `coingecko`, `binance`, `kraken`, `enablebanking`, `aiCounsel` (Yahoo charts), `gemini`, `fortuneo`.
