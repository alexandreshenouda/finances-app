---
name: testing
description: "Vitest test suite of finances-app. Use before writing, fixing or reviewing tests in test/, touching vitest.config.mts, test stubs (test/stubs/*), mockFetch (test/http.ts), factories, coverage thresholds, the tests.yml CI workflow or the README badges job, or when a src/lib import breaks tests (Flow parse error, missing native module)."
---

# Unit tests (Vitest)

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Unit tests (Vitest) — `test/`
Logic only; **no UI tests** (deliberate user rule — don't add them unprompted). All of
`src/lib` is covered — the financial calculations, but also `store`, `debugLog`, `confirm`,
`secure`, `i18n`, every price source in `prices/` and every connector in `connectors/`
(≈ 98 % statements / 92 % branches). `coverage.thresholds` in `vitest.config.mts` fails
`npm run test:coverage` (hence CI) below **90 %** on any metric — add tests with new code.

- CI: `.github/workflows/tests.yml` runs `npm ci && npm run test:coverage` (Node 22) on every
  `pull_request` and on pushes to `main`. Keep the suite runnable under plain Node with
  no secrets and no live HTTP calls — that workflow provides no secrets.
- README badges (tests pass % + `src/lib` line coverage): on `main` pushes only, a separate
  `badges` job (the only one with `contents: write`, never runs the tested code) turns the
  Vitest reports into shields.io endpoint JSON via `.github/scripts/make-badges.mjs` and
  force-pushes them as a single commit to the orphan **`badges`** branch — don't merge or
  base anything on that branch. `coverage.reportOnFailure` is on so a red run still updates
  the badges instead of leaving the last green numbers up.
- Runner: **Vitest** (`npm test`, `npm run test:watch`), config in `vitest.config.mts`.
  It is `.mts` (not `.ts`) because `package.json` has no `"type": "module"` and Vite's
  native config loader warns on ESM-in-CJS; `tsconfig.json` includes `**/*.mts` so the
  config is still typechecked.
- **Why aliases are needed**: `src/lib` is JSX-free TypeScript, but its import graph reaches
  five modules Node cannot load — `expo-localization` (pulled in by `lib/i18n.ts`, itself
  imported by `format.ts`), `expo-secure-store` (`secure.ts`),
  `@react-native-async-storage/async-storage` (zustand `persist` in `store.ts`, reached from
  `fx.ts` → everything), `expo` (`requireOptionalNativeModule` in `nativeCookies.ts`; its stub
  exposes `__nativeCookies` / `__nativeModules` — delete `NativeCookies` to simulate an old
  build), and `react-native` itself (`Platform` in `secure.ts` and
  `prices/{justetf,yahoo}.ts` — written in Flow, which rolldown refuses to parse). They
  are aliased to in-memory stubs in `test/stubs/`. **Everything else is the real code**:
  don't mock app modules, and if a new `src/lib` import breaks a test with a parse error
  about Flow or a missing native module, add a stub rather than mocking the caller.
- **Stub test hooks**: the stubs expose test-only controls — `Platform.OS` is mutable (set
  `'web'` to exercise CORS-proxy / localStorage branches, reset to `'android'` after),
  `__setLocales` (`expo-localization`), `__secureMemory` (`expo-secure-store`). Import those
  from `./stubs/…` directly, not from the package name: tests are typechecked by `tsc`
  against the real package types, and the alias makes both paths the same module instance.
  Exception: after `vi.resetModules()` (used by `yahoo.test.ts` to drop its module-level FX
  cache) the app module gets a *fresh* stub — re-import `Platform` from the same registry.
- **Network**: never let a test hit the network. `test/http.ts` `mockFetch([[pattern, reply]])`
  stubs global `fetch` with an URL router (first match wins, unrouted URL = network error)
  and records calls; clean up with `vi.unstubAllGlobals()`. Trade Republic's WebSocket is a
  scripted `FakeWebSocket` in `traderepublic.test.ts`. Synthetic JustETF pages
  (`test/justetfPages.ts`) mirror the real markup (`data-testid`, `data-overview` blocks) —
  if JustETF changes its HTML, update those builders from a real page, not from the regexes.
- **Store tests**: `useStore` is a singleton persisted on every `set` — reset with
  `resetAll()` in `beforeEach`, and remember `setState` immediately overwrites the
  AsyncStorage stub (seed storage *after* it when testing rehydration).
- `@/…` path aliases are re-declared in the Vitest config (Vite doesn't read tsconfig
  `paths`); `@/assets/…` must stay listed **before** the generic `@/…` rule, order matters.
- Object factories live in `test/factories.ts` (`account`, `holding`, `snapshot`,
  `property`, `loan`, `objective`, plus fixed `RATES`) — extend those rather than
  hand-rolling entities in each test.
- **Assert against an independent formula, not against the implementation.** The loan
  tests recompute expected balances with the closed-form annuity
  (`P·i/(1−(1+i)^−n)` and `P(1+i)^k − pay·((1+i)^k−1)/i`) while `realestate.ts` simulates
  month by month — the point is that the two agree. Same spirit elsewhere: interpolation
  expectations are written as `100 + 20 × 366/1461`, not as a copied magic number.
- Anything that reads the real clock (`todayKey()` defaults: manual/local property
  valuation, PEA/AV seniority) must be called with an explicit `today`/date argument, or
  pinned relative to `new Date()` — never hardcode a date that will age out.
- **Timezone**: CI runs in UTC (no DST), so local-time date bugs only show up on a dev
  machine. Date keys are parsed as `${key}T12:00:00` (local) across `src/lib`; that is safe
  for calendar fields and for day counts rounded with `Math.round(ms / 86_400_000)`, but
  **not for raw millisecond ratios** — a DST change in between skews them by an hour.
  Parse in UTC there (`Date.parse(`${key}T00:00:00Z`)`, cf. `houseIndexValueAt`), and pin
  `process.env.TZ` to a DST zone (e.g. `Europe/Paris`) in the test, as `houseIndex.test.ts` does.
