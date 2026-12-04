---
name: wealth-insights
description: "Advice and analysis engines of finances-app. Use before editing src/lib/diversification.ts (computeInsights, insights, fee audit, overlap, PEA/AV seniority), InsightCard / DiversificationSection, classification.ts / justetf.ts (JustETF scraper, classification cascade, retry cooldown, JustEtfUnavailableError), CountryCode, src/lib/objectives.ts (epargne de precaution, suggestPrecaution, precautionBuildPlan), or the projection engine (src/lib/projection.ts, ProjectionCard)."
---

# Diversification, classification, precaution savings, projection

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## JustETF scraper & Diversification classification (`src/lib/prices/justetf.ts`, `src/lib/prices/classification.ts`)
- **JustETF scraper** (`justetf.ts`) fetches and parses live public profile HTML for ETFs (`/en/etf-profile.html?isin=<ISIN>`) and single stocks (`/en/stock-profiles/<ISIN>`), with fallback to `/fr/...` endpoints.
- **ETF look-through composition**: extracts real underlying countries (`countryWeights`), sectors (`sectorWeights`), top 10 holdings (`topHoldings`: ISIN, name, weight), ongoing charges (`ter` / `feesPct`), fund name and domicile.
- **Single stock profile**: extracts country of domicile, industry/sector (FactSet RBICS / GICS), name, market cap, and dividend yield.
- **Classification cascade** in `classification.ts`:
  1. CoinGecko for crypto assets (`sector: 'crypto'`).
  2. JustETF web-scraping by ISIN (first tries ETF profile, then Stock profile) → stores `countryWeights`, `sectorWeights`, `topHoldings`, `feesPct`, with `classificationSource: 'justetf'`.
  3. Yahoo Finance search (`searchYahooSymbol`) by ISIN/symbol for stock sector.
  4. Local fallback table (`referenceEtfs.ts`) for common ETFs offline.
  5. ISIN country prefix fallback for legal domicile.
- **Retry cooldown**: when all sources fail to find sector/country data for an ISIN, `Holding.classificationRetryAfter` (ISO timestamp) is set 7 days in the future. The `needsClassification(h)` helper (exported from `classification.ts`) checks this field before queuing a holding — preventing repeated HTTP scrapes on every Diversification screen focus. The same helper is used both by `classifyHoldings()` and by the `useFocusEffect` in `DiversificationSection.tsx` so the logic stays in one place.
- Network errors (transient failures) are **not** cooled down — those holdings remain eligible for the next focus so they retry automatically when connectivity is restored. This relies on the scrapers telling "unreachable" apart from "not found": `fetchJustEtf*` return `null` only for a missing/non-profile page (HTTP 4xx, or a page a web proxy actually relayed) and **throw `JustEtfUnavailableError`** on fetch failure, timeout, HTTP 429/5xx or when no CORS proxy relayed anything — such failures are never stored in the JustETF session cache. `searchYahooSymbol` likewise returns `[]` for an unknown query but **throws** when the search is unreachable. Don't turn those throws back into `null`/`[]`: an offline Diversification visit would then put every unclassified holding on the 7-day cooldown (that regression existed until the scrapers were fixed).
- **Force re-classification**: triggered via the "Classer mes lignes" button in the Diversification section or "Reclassifier toutes les lignes" in Paramètres → Avancé (`classifyHoldings({ forceAll: true })`). This wipes the in-memory JustETF cache via `clearJustEtfCache()` and re-queries JustETF / Yahoo for all holdings regardless of existing classification.
- `CountryCode` in `src/lib/types.ts` covers major global markets (`FR`, `DE`, `IT`, `ES`, `NL`, `BE`, `LU`, `IE`, `GB`, `CH`, `SE`, `DK`, `NO`, `FI`, `AT`, `PT`, `GR`, `IS` for Western Europe; `PL`, `CZ`, `HU`, `RO`, `TR` for Eastern Europe; `US`, `CA`, `MX`, `BR`, `CL`, `CO`, `PE`, `AR` for the Americas; `JP`, `AU`, `NZ`, `SG`, `HK` for developed Asia-Pacific; `CN`, `TW`, `KR`, `IN`, `TH`, `MY`, `ID`, `PH`, `VN`, `PK` for Emerging Asia; `SA`, `AE`, `QA`, `KW`, `BH`, `OM`, `IL`, `EG`, `MA` for Middle-East/North Africa; `ZA`, `NG`, `KE` for Sub-Saharan Africa; `autre` for everything else).

## Diversification & Fiscal Advice Engine (`src/lib/diversification.ts`, `src/components/InsightCard.tsx`)
- All advice adheres strictly to AMF / MiFID II non-CIF standards: objective mathematical diagnostics, pedagogical "why it matters", and general methodology action hints (no individual buy/sell product recommendations).
- `Account.openingDate` (ISO `YYYY-MM-DD`) tracks tax wrapper opening date, enabling automated computation of seniority and tax milestones for PEA (5-year mark for capital gains tax exemption and partial withdrawals) and Assurance-Vie (8-year mark for annual capital gains tax allowances: 4,600 € / 9,200 €).
- Look-through overlap detection crosses the `topHoldings` from JustETF and direct stocks to detect hidden mega-cap concentration across multiple funds.
- Fee audit combines `Holding.feesPct` and `Account.fees.managementPct` to calculate weighted annual costs and alert on expensive actively managed funds.
- **Coverage pool** (`classifiablePool`): PEA / CTO / private equity / crypto accounts in full,
  plus — in other wrappers (assurance-vie, PER…) — only the holdings that are listed (ISIN) or
  already classified, i.e. the unités de compte; a fonds euros has neither and stays out. Every
  holding counted as covered is thus in the pool, so coverage can't exceed 100 % (classified
  life-insurance UCs used to show "146 % des lignes classables couvertes").
- **Reference profile** (`store.riskProfile`): `prudent` / `equilibre` / `dynamique` have fixed
  targets (`TARGET_ALLOCATIONS`); `personnalise` uses `store.customAllocation` (**percent** per
  `AllocationBucket`, default = the équilibré split), edited in `CustomAllocationEditor.tsx` (shown
  under the chips when that profile is selected; Save only enabled when the total is 100 %). Always
  go through `targetAllocation(profile, custom)` — it renormalises a custom split by its sum and
  falls back to équilibré when it is missing/invalid. `computeAllocationComparison` and
  `computeInsights` take the custom split as an optional extra argument / field.
- `riskProfile` and `customAllocation` are part of `AppData` (backup export). `importData` only
  applies them when valid (`isRiskProfile` / `sanitizeCustomAllocation`); an older export without
  them keeps the current setting.
- Cards in `InsightCard.tsx` support accordion expansion (`whyKey` and `actionKey`) and category filtering chips in `DiversificationSection.tsx`.

## Épargne de précaution : suggestion & conseils (`src/lib/objectives.ts`, `src/lib/diversification.ts`)
- The `epargne_precaution` objective stores `securityMonths`, `monthlyExpenses` and optional
  `monthlyIncome`. **`monthlyExpenses` now means *dépenses vitales*** (essential expenses) — the
  field name was kept so existing backups/imports stay valid; the target is still
  `securityMonths × monthlyExpenses` (`epargnePrecautionTarget`), so projection/objective
  progress are unchanged.
- `suggestPrecaution(vital, income?)` is the single source of the suggestion: months by
  vital/income ratio tiers (`PRECAUTION_MONTHS_TIERS`: <50 % → 3, 50–70 % → 4, 70–85 % → 5,
  ≥85 % → 6; `PRECAUTION_DEFAULT_MONTHS` = 3 without income), a `budget` status
  (`unknown`/`comfortable`/`tight`/`deficit`) and the monthly margin. `precautionBuildPlan`
  turns a shortfall into a monthly effort (`PRECAUTION_MARGIN_SHARE` = half the margin) and a
  duration. Reuse these in UI and insights — don't re-derive thresholds.
- `objective-form.tsx` shows the suggestion live with an "Appliquer la suggestion" button that
  only sets `securityMonths` (the amount is always months × vital expenses).
- `precautionAdvice` in `diversification.ts` emits: `precaution-missing`,
  `precaution-budget-deficit`, `precaution-income-missing`, `precaution-target-low` /
  `-high` (vs suggestion; high = more than suggestion + 3 months), and the cushion level
  `cash-cushion-low` (<50 %) / `cash-cushion-building` (50–100 %) / `cash-cushion-high` (>200 %),
  whose action becomes `cash_cushion_plan_action` when the margin is known. `idleCashAudit`'s
  threshold also accepts one month of income on the current account.
- Insight params are pre-formatted with `formatEur` at compute time, so the `useMemo` of
  `computeInsights` in `DiversificationSection.tsx` lists `privacyMode` as a dependency — keep it,
  or toggling the eye leaves amounts unmasked in the cards.

## Wealth Projection Engine (`src/lib/projection.ts`, `src/components/ProjectionCard.tsx`)
- Located under the objectives section on the Synthèse tab (`src/app/(tabs)/index.tsx`).
- Simulates future wealth month-by-month over horizons (3, 5, 10, 15, 20, 30 years).
- **True debt amortization**: in Net mode, outstanding loan balances are calculated at every future month via `loanBalanceAt(loan, futureDateKey)`, naturally reflecting real debt payoff and the resulting equity build-up.
- **Historical CAGR or Custom rate**: users can input an annual return rate or calculate the geometric annualized growth rate (CAGR) on any historical timeframe (`1M`, `3M`, `6M`, `1A`, `MAX`) dynamically evaluated on their actual assets.
- **Monthly contributions, fees & inflation**: includes monthly savings annuities, annual fee drag estimation (difference vs 0% fees), and inflation discounting to visualize in constant euros of purchasing power.
- **Objectives reach detection**: strictly aligns with `src/lib/objectives.ts` — already reached objectives (`current >= target`) are excluded from display; calculations use dedicated financial / liquid pools and never include physical real estate (`reVal`), regardless of the real estate toggle.
- **Saved scenarios**: multiple projection scenarios (`SavedProjection`: name, description, settings) can be saved, updated, and reloaded.
- Persisted in `store.projectionSettings` and `store.savedProjections` across app sessions, and included in `exportData()` / `importData()`. All holding classifications (`sectorWeights`, `countryWeights`, `topHoldings`, `feesPct`) and `objectives` are also fully covered in export/import.
