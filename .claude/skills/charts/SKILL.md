---
name: charts
description: "Historical charts of finances-app. Use before editing src/components/LineChart.tsx, value vs percent chart mode (chartMode, toPerformanceSeries, performanceSeries, buildLatentGainSeries, Snapshot gain/cost), the Synthese screen src/app/(tabs)/index.tsx (header refresh icon, sync message), account/[id].tsx or property/[id].tsx charts, PERIODS / PeriodChips, or the crosshair/tooltip."
---

# Historical charts, performance mode, period chips

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Historical charts: Value vs Performance (%)
All historical curves (`src/app/(tabs)/index.tsx`, `src/app/account/[id].tsx`,
`src/app/property/[id].tsx`) support toggling between absolute value over time (currency)
and relative performance over time (in %).
- The mode (`'value' | 'percent'`) is stored in `store.chartMode` (persisted, default `'value'`).
- In `'percent'` mode, points are transformed via `toPerformanceSeries` (`src/lib/portfolio.ts`),
  starting at 0.0% at the beginning of the period.
- **The % transform alone is not enough**: `(v - base) / |base|` is *affine*, so with a y-axis
  auto-scaled to `[min, max]` of the plotted values the percent curve came out pixel-identical
  to the value curve. `LineChart` (`src/components/LineChart.tsx`) therefore, in `'percent'` mode:
  forces `0` into the y-domain (the 0 % reference is always on screen), anchors the area fill on
  `y(0)` instead of the chart bottom, and paints stroke + area through a hard-stop gradient at
  `y(0)` — the series `color` above 0 %, `C.negative` below. Same rule for the crosshair dot and
  the tooltip text. Keep the 0 in the domain if you touch that scale, or the two modes look alike again.
- SVG gradient ids are per-instance (`useId`) because several charts can share a page
  (Synthèse + `ProjectionCard`) and ids are document-global on web.
- The tooltip also shows `SeriesPoint.rawValue` (the currency amount behind the %), set by
  `toPerformanceSeries`. In `'value'` mode it shows instead the touched point's change since the
  first point of the window (`seriesDelta([points[0], touched])`, € and %, positive/negative
  colour) — every `LineChart` in value mode gets it (property, projection included).
- Under privacy mode, percentages remain visible while currency amounts are masked.
- **Performance (%) = latent +/- value when available** (Synthèse and account screens):
  `recordSnapshot` (store) stores `Snapshot.gain` / `.cost` (EUR, from `accountGain` — holdings
  with a PRU only) **only when the snapshot is for today** (the holdings in memory describe the
  present). `buildLatentGainSeries` forward-fills them like `buildSeries` and plots
  Σ gain / Σ cost (ownership-weighted, `rawValue` = gain in EUR, *not* rebased: 0 % = cost basis),
  so deposits/withdrawals don't move the curve; a sale moves its gain out of "latent".
  `performanceSeries()` picks it when it has ≥ 2 points in the window, else falls back to
  `toPerformanceSeries` of the balance series (`basis: 'latent' | 'balance'`) — the screens show
  a note (`chart.perf_*`) saying which basis is used. In `'percent'` mode both screens show a
  latent-gain pill: the last latent point when `basis === 'latent'`, otherwise the **current**
  gain from the PRUs (`accountGain` on the account screen, `latentGainTotal` — share-weighted — on
  the Synthèse), so a freshly connected account (only today's snapshot carries `gain`/`cost`)
  still shows its latent gain while the curve falls back to the balance. Snapshots older than this feature have no
  `gain`/`cost`; there is no backfill. Real estate (property screen, real-estate part of the
  Synthèse) stays balance-based. The demo generator writes `gain`/`cost` on its snapshots.
- **Crosshair index is stale-prone**: `LineChart`'s `touchIdx` survives a change of `points`
  (period chip, refresh, resync), and `onResponderRelease` never fires when the parent
  `ScrollView` / pull-to-refresh steals the gesture. Always read the point through the guarded
  `touched` (`points[touchIdx] ?? null`), keep `onResponderTerminate` and the reset-on-`points`
  effect — a bare `points[touchIdx].value` crashed the Android app (`Cannot read property
  'value' of undefined`).

## Synthèse header refresh
The Synthèse screen overrides `headerRight` with `navigation.setOptions` to put a refresh icon
next to `PrivacyToggle` (there is no full-width refresh button any more; `RefreshControl` is a
no-op on web, so the icon is the only web entry point). The sync message is `{ text, ok }`:
success is shown in `C.positive` and clears itself after `SUCCESS_MESSAGE_MS`; a warning/error
stays in `C.warning` until the next refresh.

## Period chips
`PERIODS` includes `1J`/`1S` (day/week) in addition to the longer spans. Only
`PERIODS_PRIMARY` (5 entries) render as chips; the rest live behind a `···` dropdown
in `PeriodChips` (`src/components/ui.tsx`) — keep this split if adding new periods, the
dropdown exists so the chip row never grows past what fits on a phone screen.
