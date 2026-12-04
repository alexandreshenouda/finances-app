# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code.

# Documentation update requirement (MANDATORY)
**Always update `README.md` and the agent docs whenever you implement, extend or modify features,
settings, architecture patterns, or configuration options** — this file for rules that apply
everywhere, the matching `.claude/skills/<area>/SKILL.md` for notes about one area (create a new
skill, and add it to the table below, for a new area). Keep documentation accurate and
synchronized with the codebase in the same commit / PR.

# Area skills — read the matching one before touching an area
This file only holds the rules that apply to every change. Everything specific to one area —
protocol details, past regressions, "don't do X again" notes — lives in a skill under
`.claude/skills/`. Claude Code loads them on demand (Skill tool); any other agent: open the
`SKILL.md`. **Before editing code in one of these areas, read its skill**; when a change spans
several, read each.

| Skill | Read before touching |
|---|---|
| `app-structure` | tab hosts & sections (`src/app/(tabs)/`, `src/components/sections/`), section toggles, deep links, Settings sub-screens, app lock |
| `ui-design-system` | any screen/component styling: `FONT`/`RADIUS`/`SPACE`/`TABULAR`/`CONTENT` tokens, `ui.tsx` primitives, icons, motion, accessibility, contrast, account types & colors |
| `charts` | `LineChart`, value vs % mode & latent-gain series, period chips, Synthèse screen & header refresh |
| `budget` | `budget.ts`, Budget tab, `budget-form`, budget insights |
| `wealth-insights` | `diversification.ts`, JustETF / classification, `objectives.ts` (épargne de précaution), `projection.ts` |
| `ai-counsel` | `aiCounsel.ts`, `StockCounselView`, `ai-settings`, `holding-detail`, IA section |
| `real-estate-loans` | `realestate.ts` loans (immo/conso, stepped), `LoanCard`, `loan-form`, DVF local valuation |
| `connectors` | any connector/import: `persistExternalAccounts`, manual → synced account merge (`accountMerge.ts`, `account-merge.tsx`), cash flows & PEA ceiling (`cashflows.ts`), debug log & anonymisation (`debugLog.ts`, `logAnonymize.ts`), new-connector checklist |
| `connector-traderepublic` | `connectors/traderepublic.ts` (WS topics, envelopes, timeline history) |
| `connector-fortuneo` | `connectors/fortuneo.ts`, `ft-connect.tsx`, `tools/fortuneo-probe.mjs` |
| `connector-boursobank` | `connectors/boursobank.ts`, `bb-connect.tsx`, `modules/native-cookies/` |
| `revolut-import` | `src/lib/imports/` (Invest CSV ledger, consolidated statement), `revolut-import.tsx` |
| `testing` | anything in `test/`, `vitest.config.mts`, stubs, coverage, CI tests & badges |
| `release-and-assets` | Android APK workflows & signing, `eas.json`, demo data & README screenshots, logo PNGs |
| `run` | starting the web app, screenshots, checking that a UI change really works |

# Rules that apply to every change

## Navigation: 5 tabs maximum (user rule)
The tab bar holds **at most 5 tabs**: `index` (Synthèse), `patrimoine`, `budget`, `analyse`,
`settings`. Do **not** add a 6th tab — a new area goes inside an existing tab as a *section*
(`SectionSwitcher`; details in `app-structure`).

## `experiments.reactCompiler` MUST stay `false` in app.json
Privacy mode (see below) masks money via a module-level flag read outside React's data
flow. The React Compiler memoizes JSX on visible deps only, can't see that flag, and
silently breaks masking in some components but not others. Do not re-enable it unless
masking is first rewritten to flow through props/context/store subscription.

## Privacy mode (mask amounts)
- Eye icon in every tab header (`src/components/PrivacyToggle.tsx`) toggles
  `store.privacyMode` (persisted).
- Masking itself lives in `src/lib/format.ts`: `formatMoney`/`formatEur` return `••••`
  when a module-level flag is on. The store pushes that flag via
  `useStore.subscribe((s) => setMaskedMoney(s.privacyMode))` in `store.ts` (avoids a
  store↔format import cycle).
- `formatPct` is never masked — percentages (gains, allocation, rates, ownership %,
  loan progress) always stay visible.
- **Any new screen that displays money must add `useStore((s) => s.privacyMode);`**
  (a bare subscription, value unused) so it re-renders when the toggle flips. Screens
  that only show quantities/percentages don't need it.
- Values pre-formatted with `formatEur` inside a `useMemo` (insight params, budget advice) need
  `privacyMode` in that `useMemo`'s deps, or toggling the eye leaves them unmasked.

## Theming & dynamic styles (`useStyles`)
- The app supports two themes (`'or'` sombre/or by default, and `'classique'` bleu-ardoise),
  selectable in **Paramètres → Affichage** and persisted in `store.theme`.
- `C` in `src/constants/theme.ts` is mutable and updated by `setTheme(themeName)` via `useStore.subscribe`.
- `ACCOUNT_TYPE_COLORS` in `src/lib/types.ts` is also updated by `setAccountTypeColors(themeName)`.
- **Crucial React Native rule**: `StyleSheet.create` must NOT be called once at module scope with `C.*`
  values (which would freeze colors at module initialization time). Always wrap styles in a `makeStyles`
  factory function and call `const styles = useStyles(makeStyles);` inside each component. `useStyles`
  memoizes the StyleSheet on the active theme and recalculates automatically upon theme switch.
- **Themed dialogs & alerts**: `notify` and `confirmAction` in `src/lib/confirm.ts` do not use native OS/browser `Alert.alert` or `window.alert` (which break the dark/gold theme). They are backed by a zustand store and rendered by `<ThemedDialogContainer />` in `src/app/_layout.tsx`, using `Modal`, `C.card`, `C.border`, `C.text`, and `useStyles`.

## UI: theme palette & shared primitives (user rule)
**All** UI added to this app (icons, screens, charts) reuses the palette `C` and the primitives in
`src/components/ui.tsx` — never ad-hoc colors (`withAlpha(color, a)`, not `rgba(...)` literals).
No raw `fontSize` / `borderRadius` numbers in screens (`FONT` / `RADIUS`), amounts spread
`...TABULAR`, every scroll `content` spreads `...CONTENT`, lists use `ListCard` / `ListRow` /
`GroupHeader`, touch targets ≥ `TOUCH_MIN`, a custom `Pressable` sets its own accessibility props.
Icons are hand-drawn line SVGs (24 viewBox, stroke 2, round caps) in `TabIcons.tsx`. UI text is
in French by default (translated, see below). The full catalogue is in `ui-design-system`.

## Translations (fr / en / de)
- Every user-visible string goes through i18next, keys in `src/i18n/locales/{fr,en,de}.json`.
  Components use `const { t } = useTranslation()`; `src/lib` (which has no hooks) imports
  the instance — `import i18next from '../i18n'` — and calls `i18next.t(...)` **at the
  moment the message is built**, so it follows the current language.
- Error / warning messages surfaced by `src/lib` (connector sync warnings, price/FX/
  classification errors, geocoding & DVF errors) live under `errors.*`. Use
  `errors.prefixe` (`{{source}} : {{message}}` in fr, no space before the colon in en/de)
  instead of hand-concatenating `` `${name} : ${msg}` ``. Proper nouns (Trade Republic,
  Yahoo…) are passed as interpolation values, not translated. Debug-log text
  (`logDebug*`) stays untranslated — it is a dev tool.
- Never rely on `t(key, { defaultValue })` to paper over a missing key: the fallback is
  French in every language. `test/i18n.test.ts` fails if fr/en/de don't declare exactly
  the same keys. Dynamic keys (`` t(`objectives.${category}`) ``) must point at an
  existing section — a wrong prefix renders the raw key on screen (this happened with a
  non-existent `objectiveCategories.*` in `ProjectionCard`).
- Tests run in French (i18next default), so existing assertions on French messages
  stay valid after moving a literal into the locale files.

## Ownership quote-part (SCI / indivision)
Both `Property.ownershipPct` and `Account.ownershipPct` (optional, `undefined` = 100%)
follow the same pattern: the raw/detail value is always shown in full, but only the
owned share is counted in aggregates (net worth totals, patrimoine series, allocation
by type). Helpers: `ownershipShare(property)` and `accountShare(account)`
(`src/lib/realestate.ts` / `src/lib/portfolio.ts`). `buildSeries` takes an optional
per-account `weights` map for this.

## Network calls & debug log
- **Every HTTP request in `src/lib` goes through `tracedFetch(tag, url, init)`, never a bare
  `fetch`** (a bare call is invisible in Paramètres → Outils développeur). Exception: Trade
  Republic keeps its own hand-written logs — don't wrap it too. Don't add a `logDebug('GET …')`
  next to a `tracedFetch`.
- The log is semi-anonymised (`src/lib/logAnonymize.ts`); headers and bodies are never logged and
  secret query params are masked by `redactUrl` (`SECRET_PARAMS`). **Code that logs a new personal
  field must add its key or pattern there, with a test.** Details: `connectors` skill.

## Data model changes
- A new field on `AppData` or on an entity type in `types.ts`: cover it in `exportData()` /
  `importData()` / `resetAll()` (store) and mirror it in `demo/generate-demo-data.mjs`, which
  hand-writes entities and is not typechecked (`release-and-assets`).
- Account types are centralized in `src/lib/types.ts`: extend `AccountType` plus
  `ACCOUNT_TYPE_LABELS` / `ACCOUNT_TYPE_ORDER` / `ACCOUNT_TYPE_COLORS` — `tsc` lists what's
  missing, nothing else needs touching (color rules in `ui-design-system`).
- Secrets (API keys, bank passwords) go to secure storage (`src/lib/secure.ts`), never to the
  persisted zustand store.

## Advice engines are non-CIF
Budget, diversification, précaution and AI advice stay within AMF / MiFID II non-CIF limits:
arithmetic diagnostics, benchmarks and general methodology only — never an individual buy/sell
or product recommendation.

## Verification workflow
- **SDK 58 / React Native 0.88 Strict TypeScript API**: deep imports from `react-native/Libraries/*`
  are type errors and host refs use instance types — `useRef<ViewInstance>(null)` (also
  `TextInputInstance`, …), not `useRef<View>`. Node ≥ 22.13 is required (CI uses 22). If `npm install`
  hits an ERESOLVE on `expo-symbols` after a bump, regenerate `package-lock.json`.
- `node_modules` is **not present by default** — run `npm install` first, before any
  typecheck or build (fresh clone / fresh session).
- Typecheck: `node_modules/.bin/tsc --noEmit` directly. Do **not** use `npx tsc` — an
  rtk shell hook rewrites `npx` commands and resolves to the wrong tsc.
- Bundling check: `node_modules/.bin/expo export --platform web` (not `npx expo`,
  rewritten to `npm run expo` by the same hook and breaks) — always `rm -rf dist`
  after. Metro can **segfault on the very first start** right after "Starting Metro
  Bundler" — this is a flaky env crash, not a code error; just re-run and it bundles
  fine.
- After changing `app.json` experiments (e.g. reactCompiler) or adding new routes,
  typed routes and the Babel/Metro cache can go stale: run `expo start --clear` once
  to regenerate `.expo/types/router.d.ts` and clear the compiler cache before trusting
  a "TSC_OK" that still fails at runtime.
- Unit tests: `node_modules/.bin/vitest run` (or `npm test`). This is the fastest
  feedback loop for anything in `src/lib`.
- Pure calc logic (e.g. the loan amortization in `realestate.ts`) can also be validated
  ad hoc with a standalone `node script.mjs` instead of the app — importing the zustand
  store pulls in AsyncStorage/react-native, which only work inside the app runtime. Prefer
  adding a Vitest case in `test/` over a throwaway script: the stubs already make that
  import graph work under Node.
- A UI-visible change is checked in the running web build (`run` skill), not only by tsc/bundling.

## Unit tests — essentials (full guide: `testing` skill)
- Logic only: **no UI tests** (deliberate user rule — don't add them unprompted). `src/lib` is
  fully covered and `npm run test:coverage` (CI, every PR) fails below **90 %** on any metric —
  add tests with new code.
- No live HTTP and no secrets in tests: `test/http.ts` `mockFetch` stubs `fetch`.
- Don't mock app modules: native-only imports are aliased to stubs in `test/stubs/`; add a stub
  when a new `src/lib` import breaks the suite.
- **Assert against an independent formula, not against the implementation**; never hardcode a
  date that will age out (pass an explicit `today`); raw millisecond ratios between date keys
  must be computed in UTC (DST).
