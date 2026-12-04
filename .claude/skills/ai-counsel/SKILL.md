---
name: ai-counsel
description: "AI stock analysis of finances-app. Use before editing src/lib/aiCounsel.ts (Yahoo multi-timeframe fetch, computeTechnicalAnalytics, Gemini REST call), src/components/StockCounselView.tsx (FanChartSvg, technical signals display), src/app/ai-settings.tsx, holding-detail.tsx, the IA section of analyse.tsx, the Gemini API key storage, or SelectField / react-native-svg Text rendering on Android."
---

# InvestCounsel AI & stock insights

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## InvestCounsel AI & Stock Insights (`src/lib/aiCounsel.ts`, `src/components/StockCounselView.tsx`, `src/app/(tabs)/analyse.tsx`)
- **Dual entry points**:
  1. **IA** section of the Analyse tab (`src/app/(tabs)/analyse.tsx`, visibility toggled via `store.showAiTab` in **Paramètres → Affichage**) with universal ticker/ISIN search, user watchlist (`store.aiWatchlist`), popular presets, and quick-select chips for all detained portfolio holdings.
  2. **Detained holdings integration**: clicking any holding row in an account (`src/app/account/[id].tsx`) opens `src/app/holding-detail.tsx`, which embeds `<StockCounselView embedded ... />` for that holding (automatically resolving Yahoo ticker from `symbol`, `isin`, or `name`) and provides a button to open it in the full IA section (as well as an edit button for manual holdings).
- **Pure logic in `src/lib/aiCounsel.ts`**:
  - Multi-timeframe Yahoo Finance fetch (`1D`, `1W`, `1M`, `1Y`, `5Y`) with automatic ISIN-to-ticker resolution and web proxy routing (`/__yahoo` middleware in `metro.config.js` / `electron/main.js`, with `allorigins.win` fallback) — never calling `query1/query2.finance.yahoo.com` directly from a browser or `corsproxy.io` (which now returns 401/403).
  - `computeTechnicalAnalytics`: calculates moving averages (`SMA 20/50/200`, `EMA 20`), `RSI(14)`, `MACD(12,26,9)`, annualized volatility, max drawdown, `ATR(14)`, Sharpe estimate, 52W positioning, pivot levels (`S1/S2/R1/R2`), a 7-factor algorithmic sentiment score (`0–100`), and a 12-month log-normal drift & volatility cone (`quantProjections` for `3M`/`6M`/`1Y` and `futureCone`).
  - `generateGeminiInvestmentCounsel`: calls the Gemini REST endpoint (`generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`) directly via `fetch` (no SDK dependency, works across native/web/Electron and `test/http.ts` mocks) with automatic model fallback on 404/429/503 and localized output (`fr`/`en`/`de`).
- **Future-price card** (`FanChartSvg` in `StockCounselView.tsx`): scenarios carry a stable `key`
  (`3M`/`6M`/`12M` quant, `3M`/`12M`/`3Y` Gemini); the chart draws **only the selected horizon**
  (`selectedHorizon`, default `3M`, falls back to the first scenario when switching source) as a
  √t-widening cone, and end labels are spread ≥ 12 px apart (Bull and Base sit just above their
  line). Don't plot several horizons on one chart again — their Bull/Base/Bear labels overlapped.
- **One string per SVG `<Text>`**: `Bull: {price}` is two JSX children, which react-native-svg
  renders on Android as two spans *each* anchored at `x` (`textAnchor="end"`/`"middle"`) — they
  were drawn on top of each other, while the web lays them out in sequence. Build the label with
  a template literal (`` {`Bull: ${price}`} ``).
- **Technical signals are translated at display time**: `SignalFactor.factor` / `.detail`,
  `sentimentRegime` and `trendDirection` stay English enums/texts because they go into the Gemini
  prompt and drive colours; the UI renders `factorKey` / `detailParts` (keys + params under
  `ai.signaux.*`, parts joined by « • »), `signal_*`, `regime_*` (`REGIME_KEYS`) and
  `tendance_*`. A new factor or detail needs its key in fr/en/de — `aiCounsel.test.ts` checks
  every key the engine emits and its `{{params}}`.
- **`SelectField` height**: on Android the native `Picker` is left at its own height (`minHeight:
  TOUCH_MIN`); a fixed `height: 44` cropped the bottom of the text. Web/iOS keep `height: 44`.
- **API Key security & Settings (`src/app/ai-settings.tsx`)**: the Gemini API key is configured in **Paramètres → Intelligence Artificielle (Gemini)** (`src/app/ai-settings.tsx`, also accessible from **Paramètres → Connexions** `src/app/connections.tsx`) and stored exclusively in device secure storage (`expo-secure-store` via `src/lib/secure.ts` under `GEMINI_SECRET_KEY = 'gemini.apiKey'`, purged on full data wipe alongside exchange/bank secrets) — never in AsyncStorage (`store.ts`). Non-secret preferences (`aiWatchlist`, `aiLastSymbol`, `aiModel`, `aiCustomPreprompt`, `aiReports`) live in `store.ts`.
- **Regulatory disclaimer (Non-CIF) & Zero personal data transmitted**: both `StockCounselView.tsx` and `ai-settings.tsx` permanently display the regulatory non-CIF disclaimer (`ai.avertissement_legal`) and the privacy notice (`ai.confidentialite_ia_texte`). `buildAssetTelemetryContext` never sends any personal or net-worth data (accounts, balances, held quantities/amounts, cost basis, real estate, loans, or income) to Google Gemini — only public Yahoo Finance market telemetry for the analyzed ticker plus the selected generic horizon/risk enum and optional user note.
