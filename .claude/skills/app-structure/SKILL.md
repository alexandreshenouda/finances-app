---
name: app-structure
description: "Navigation and app shell of finances-app. Use before adding a screen, a section or a setting, or editing src/app/(tabs)/*.tsx hosts (patrimoine, analyse), src/components/sections/*, SectionSwitcher, show*Tab section toggles, deep links to /analyse, src/app/(tabs)/settings.tsx and its sub-screens (connections, backup, display-settings, erase-history, dev-tools), or the app lock (src/lib/appLock.ts, AppLockGate, expo-local-authentication)."
---

# App structure: tabs, sections, settings, app lock

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Navigation: 5 tabs maximum (user rule)
The tab bar holds **at most 5 tabs**: `index` (Synthèse), `patrimoine`, `budget`, `analyse`,
`settings`. Do **not** add a 6th tab — a new area goes inside an existing tab as a *section*.
- `patrimoine.tsx` and `analyse.tsx` are thin hosts: a `SectionSwitcher` (chips, hidden when a
  single section is visible) over the section components in `src/components/sections/`
  (`AccountsSection`, `RealEstateSection`, `LoansSection`, `DiversificationSection`; the AI
  section is `StockCounselView` in a ScrollView, kept mounted once opened so switching sections
  doesn't drop a running analysis). Each section owns its `ScrollView`.
- `store.showImmobilierTab` / `showEmpruntsTab` / `showDiversificationTab` / `showAiTab` now
  toggle **sections**, not tabs (names kept so the persisted setting survives). The Analyse tab
  is hidden (`href: null`) only when both of its sections are off.
- Deep link to the AI analysis of a ticker: `router.navigate({ pathname: '/analyse', params:
  { section: 'ai', symbol, isin, name, holdingId } })` — the old `/ai` route no longer exists.

## Settings tab structure
`src/app/(tabs)/settings.tsx` is a menu screen linking to sub-screens (not nested
tabs): `connections.tsx`, `backup.tsx`, `display-settings.tsx` (default period for
charts/+/- value, `store.defaultPeriod`, and default chart mode `store.chartMode`),
`erase-history.tsx` (delete snapshots before a date or between two dates, per-account
or all — for fixing bad manual entries), `dev-tools.tsx` (debug log: every network request + raw connector traffic), a
"reclassify all holdings" action (`classifyHoldings({ forceAll: true })` clearing the
JustETF in-memory cache), and a "wipe all data" action with confirmation (`store.resetAll()`).

## App lock (`src/lib/appLock.ts`, `src/components/AppLockGate.tsx`)
- `store.appLock` (persisted, **not exported** — it is a device setting; reset by `resetAll`).
  Toggled in Paramètres → Sécurité, hidden on web. Turning it on *or* off requires a successful
  `LocalAuthentication.authenticateAsync` (device passcode fallback allowed), and it cannot be
  enabled when `getEnrolledLevelAsync()` is `NONE`.
- `AppLockGate` (mounted in `_layout.tsx`) covers the app with a `Modal` — a `Modal` because an
  absolutely-positioned view would sit *under* natively presented modal screens. It starts locked
  until the store is hydrated, prompts on launch, and re-locks on return to foreground after
  `APP_LOCK_GRACE_MS` in the background (`shouldRelock`).
- `unlocksApp()` also lets the user in when the device reports no lock at all (`not_enrolled`,
  `passcode_not_set`, `not_available`) — otherwise removing the screen lock would brick the app.
- `expo-local-authentication` is imported by components only; keep it out of `src/lib` (no Vitest
  stub). Its config plugin in `app.json` sets `NSFaceIDUsageDescription`; a new native build is
  needed (not available in an old dev client).
