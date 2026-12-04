---
name: connector-traderepublic
description: "Trade Republic connector of finances-app (unofficial reverse-engineered API). Use before editing src/lib/connectors/traderepublic.ts or its tests - login and push approval, WebSocket topics (accountPairs, compactPortfolioByType, ticker, cash, taxWrapperAccountUtilization), PEA envelopes, timeline transactions history and eventType classification, or when TR changes its protocol."
---

# Trade Republic connector

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Trade Republic connector (`src/lib/connectors/traderepublic.ts`)
Unofficial, reverse-engineered API. Native-only (browser CORS blocks it), and every
sync needs a push approval in the TR app — no silent background sync.

**How to re-derive the protocol when TR changes it.** Do *not* guess topic names. The
web client at `https://app.traderepublic.com` ships the whole protocol in plain
(minified) JS: fetch `/`, crawl the `/assets/*.js` chunks it references, then grep. The
topic enum lives in the `analytics-*.js` chunk (search for `AccountPairs=`), and the
multi-account logic in `use-multi-portfolio-*.js`. This is how `accountPairs` was found
in minutes after blind topic-guessing led nowhere. A standalone Node script can replay
the whole flow (login → poll → WS) with no CORS restrictions, which is far faster than
rebuilding the app to test — cookies must be jarred manually from `set-cookie` and
passed as a `Cookie` header on the WS handshake.

**Envelopes.** `accountPairs` returns `{accounts:[{securitiesAccountNumber,
cashAccountNumber, productType}]}` where `productType` is `DEFAULT` (compte-titres) or
`TAX_WRAPPER` (**PEA**). Each envelope has its own securities *and* cash account and
must be queried separately — the `securitiesAccountNumber` at the root of
`GET /api/v2/auth/account` is the brokerage one **only**, so relying on it silently
drops the PEA entirely. The `origin:'pea'` tag seen in the web bundle is added
client-side after the fact; it is not in any server response.

**Positions.** `compactPortfolioByType` (and `V2`) take a `secAccNo` and group by
`categoryType` (`stocksAndETFs`, `privateMarkets`, `cryptos`, `bonds`, …). Fields are
`isin` + `netSize` + `name` — **not** `instrumentId`, which cost a silent-zero-holdings
bug; the parser deliberately accepts several field names and logs anything it skips
rather than dropping it quietly. `name` is in the payload, so no per-position
`instrument` subscription is needed. `compactPortfolio` and `portfolio` no longer exist
(`Unknown topic type`).

**Prices.** `ticker` id is `<isin>.<exchange>`; `LSX` is TR's default and covers stocks
and ETFs, but **not** private funds — `fetchPrice` falls back to the instrument's own
`exchangeIds` before giving up, and warns loudly instead of valuing a line at 0 €.

**Cash.** `cash` returns `[{accountNumber, currencyId, amount}]` for the main account
only; pass `{type:'cash', accountNumber}` to read a specific envelope's cash.

Accounts are emitted with stable literal `externalId`s (`traderepublic-main`,
`traderepublic-pea`, `traderepublic-private-markets`) so `persistExternalAccounts`
updates them in place instead of duplicating on every resync.

Full topic enum (93, from the web bundle) — useful if adding transactions history,
savings plans, PEA ceiling usage, etc.:

```
  L2                             accountPairs                   accruedInterestTermsRequired   addToWatchlist
  aggregateHistoryLight          aggregateHistoryLightV2        availableCash                  availableCashForPayout
  availableSize                  bondReturnV2                   bondValuationV2                cancelOrder
  cancelPriceAlarm               cancelSavingsPlan              cash                           changeOrder
  changeSavingsPlan              collection                     compactPortfolioByType         compactPortfolioByTypeV2
  confirmOrder                   createPriceAlarm               cryptoDetails                  cryptoPortfolioStatus
  customerPermissions            derivatives                    etfComposition                 etfDetails
  fincrimeBanner                 fixedIncomePortfolioStatus     fixedSavingsReturn             fixedSavingsValuation
  followWatchlist                frontendExperiment             homeInstrumentExchange         instrument
  instrumentExchange             instrumentSuitability          investableWatchlist            messageOfTheDay
  mutualFundComposition          mutualFundDetails              namedWatchlist                 neonCards
  neonNews                       neonSearch                     neonSearchAggregations         neonSearchSuggestedTags
  neonSearchTags                 newsSubscriptions              orderFeesV2                    orderUpdates
  orders                         performance                    portfolio                      portfolioStatus
  priceAlarmNotifications        priceAlarms                    priceForOrder                  priceForOrderV2
  privateMarketsOrders           privateMarketsPortfolioStatus  privateMarketsPositions        removeFromWatchlist
  savingsPlanParameters          savingsPlans                   savingsPlansV2                 settings
  simpleCreateOrder              stockDetailDividends           stockDetailKpis                stockDetails
  subscribeNews                  tape                           taxWrapperAccountUtilization   ticker
  tickerV3                       timeline                       timelineActions                timelineActionsV2
  timelineActivityLog            timelineDetail                 timelineDetailV2               timelineSavingsPlanOverview
  timelineTransactions           tradeAggregateHistory          tradingPerkConditionStatus     tradingStatus
  unfollowWatchlist              unsubscribeNews                watchlist                      watchlists
  yieldToMaturity
```

## Trade Republic: timeline history & PEA utilization
Requests derived from the web bundle, **responses checked against a real account** (2026-11):
- REST, same cookies/headers as `/api/v2/auth/account`: `GET /api/v2/timeline/transactions`
  with `pageSize`, `categoryIds` (comma-joined — several parents in one request work),
  `cashAccountNumbers[]`, `isins[]`, `olderThan` (cursor) → `{ items, cursors: { after, before } }`.
  Item: `id`, `title`, `subtitle`, `timestamp` (`…+0000`), `status` (`EXECUTED` / `CANCELED`),
  `amount: { value, currency }` (positive = money in), `eventType`, `icon` / `avatar.asset`
  (`logos/<ISIN>/v2` for a security), `cashAccountNumber`. **`action` is always
  `{ type: 'timelineDetail', payload: <id> }`** — it carries no ISIN and says nothing about
  the operation (the first version assumed `instrumentDetail` and classified everything as interest).
- `GET /api/v2/timeline/transaction-categories` → `{ categories: [{ id, name, children }] }`:
  `INVESTING` (`STOCK`, `ETF`, `CRYPTO`, …), `INCOME` (`EARNINGS_V2`, `SELLS_V2`, `CASH_IN_V2`),
  `SPENDING` (`CARD_*`, `ATM_WITHDRAWAL`, `TRANSFERS`).
- **A category is not a kind.** `INCOME` mixes interest, dividends, incoming bank transfers
  *and the proceeds of sell orders*; `TRANSFERS` only holds outgoing transfers. Classification is
  by `eventType` only (`EVENT_KINDS`): `BANK_TRANSACTION_INCOMING` → deposit,
  `BANK_TRANSACTION_OUTGOING` → withdrawal, `INTEREST_PAYOUT` → interest,
  `SSP_CORPORATE_ACTION_CASH` → dividend (ISIN read from the logo). `TRADING_TRADE_EXECUTED` is
  ignored. Any other `eventType` is **not guessed**: it is skipped, logged at error level and
  counted in a warning (`errors.tr_operations_inconnues`) — add it to `EVENT_KINDS` /
  `IGNORED_EVENTS` from the logged payload. A sign that contradicts the kind is skipped too.
- A corrected dividend shows up as a `CANCELED` item plus a new `EXECUTED` one: skipping
  `CANCELED` is what keeps it from being counted twice.
- One request per page with `categoryIds=INCOME,TRANSFERS` (`HISTORY_CATEGORIES`), only for the
  ids the server lists; a missing one adds `errors.tr_versements_non_reconnus`.
- `cashFlowsSince` (start of the window) is set only when the whole window was fetched; it makes
  `mergeCashFlows` drop previously imported flows of that window that are no longer returned
  (misclassified by an older version, or cancelled since). Manual flows (no `externalId`) and
  flows older than the window are kept. A partial or failed fetch never purges.
- WS `taxWrapperAccountUtilization` + `secAccNo` → `{ totalAmount, usedAmount }` (`{ value,
  currency }`, plus `completionDate`, `taxFree`), asked for `TAX_WRAPPER` envelopes only →
  `peaCeilingEur` / `peaDepositsEur`.
- History is best-effort: any failure adds a warning, never fails the sync. Window =
  `HISTORY_DAYS` (400), up to `HISTORY_MAX_PAGES` × `HISTORY_PAGE_SIZE` per envelope.
