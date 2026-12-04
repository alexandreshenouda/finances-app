---
name: budget
description: "Budget feature of finances-app. Use before editing src/lib/budget.ts, src/lib/budgetFlow.ts, src/components/BudgetFlowChart.tsx (Sankey flow diagram), src/app/(tabs)/budget.tsx, src/app/budget-form.tsx, BudgetItem / budgetItems / budgetIncludeLoans, actualSavings, budgetRule (50/30/20), loanBudgetLines, DonutChart, or the budget_* insights in computeBudgetInsights (diversification.ts)."
---

# Budget tab

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Budget tab (`src/lib/budget.ts`, `src/app/(tabs)/budget.tsx`, `src/app/budget-form.tsx`)
- The tab has three sections behind a `SectionSwitcher`: **Vue d'ensemble** (`synthese`: capacity,
  split, theoretical vs actual savings, 50/30/20, objectives, categories, advice), **Flux**
  (`flux`: the Sankey diagram, see below) and **Postes** (`postes`: the three item groups + the
  "include loans" option). With no item the switcher is
  hidden and the Postes section is shown directly under an `EmptyState`.
- **Postes** view: `Liste` / `Par catégorie` (`Segmented`, local state, default by category). Each
  kind group folds via its `GroupHeader` (`onPress` + `expanded`), each category via a `ListRow`
  with `expanded`; folded keys live in one `collapsed` set (`kind` or `kind:category`).
- **Expense charts** (Vue d'ensemble): `DonutChart` (generic donut exported from `PieChart.tsx`,
  which `PieChart` now wraps) switching between vital / wants and by category. Category colors
  reuse `ACCOUNT_TYPE_COLORS` values (theme-aware); categories beyond the palette are summed
  into a grey "autres" slice.
- **Flux diagram** (`src/lib/budgetFlow.ts`, `src/components/BudgetFlowChart.tsx`), modelled on
  Finary's budget calculator: income → `budget` node → groups (`essential` / `discretionary` /
  `saving` / `unallocated`) → categories, plus a 5th column of individual lines in the
  `lines` detail (income is then shown line by line too). `budgetFlow(lines, detail)` builds a
  **balanced** graph from `budgetLines()`: outflows above income come from a `deficit` source
  node, a positive remainder goes to `unallocated`. `layoutFlow()` does all the pixel math
  (node height ∝ amount, each node reserves at least `minSlot` px so labels never overlap,
  columns centered); `flowConnected()` gives the nodes lit when one is tapped (never traverses
  the budget node unless it is the one tapped). The component only draws: ribbons are thick
  stroked Bézier center lines (`linkPath`), group colors match the "Où vont vos revenus" card
  (`flowGroupColor`). Under `MIN_STEP` px per column it scrolls horizontally instead of
  squeezing labels.
  - Tap targets are absolutely positioned RN `Pressable`s over the `Svg`, **not** `onPress` on
    SVG elements: on web react-native-svg forwards responder props to the DOM (console errors)
    and the transparent hit `Rect`s were visibly drawn.
  - SVG `Text` needs an explicit `fontFamily` on web (`SVG_FONT`), otherwise the browser falls
    back to a serif font.
- `BudgetItem` (`types.ts`): `kind` (`income` / `expense` / `saving`), `amount` in EUR per
  `frequency` (`monthly` / `quarterly` / `yearly`), `category` (`BUDGET_CATEGORIES[kind]`), and
  `essential` (dépense vitale, expenses only; pre-ticked from `BUDGET_ESSENTIAL_DEFAULT`).
  Stored in `store.budgetItems`, included in `exportData()` / `importData()` / `resetAll()`.
- Everything is derived from `budgetLines()` → `budgetSummary()`; reuse them, don't re-sum in
  the UI. A `saving` item is **not** an expense: capacity = income − expenses, and scheduled
  savings are only compared against it (`unallocated`).
- `store.budgetIncludeLoans` (default on) appends `loanBudgetLines()` — the current payment
  (insurance included) of every started, unfinished loan — as essential `credit` expenses
  flagged `auto` (read-only rows). Users who typed their loan payments by hand turn it off.
- `actualSavings()` = change in account values (ownership share applied) between the window
  start and today, per month. It **includes market performance** and excludes real estate /
  loan principal — the UI says so; keep that note. Accounts with no snapshot at or before the
  window start are skipped (their first value would look like savings) and counted in
  `skippedAccounts`; under `ACTUAL_SAVINGS_MIN_DAYS` no monthly figure is returned. Day counts
  are computed in UTC (see the timezone note in the `testing` skill).
- `budgetRule()` is the 50/30/20 benchmark (needs = essential, wants = other expenses, savings
  = capacity); `objectivesMonthlyEffort()` sums `objectiveProgress().monthlyContribution`.
- `objective-form.tsx` offers "Reprendre les montants de mon budget" (essential expenses →
  `monthlyExpenses`, income → `monthlyIncome`) when the budget has essential expenses.
- **Budget advice** lives with the other insights: `computeBudgetInsights()` in
  `diversification.ts` (category `'budget'`, keys `diversification.budget_*`, thresholds in the
  exported `BUDGET_*` constants). Ids: `budget-missing`, `budget-deficit`,
  `budget-savings-rate-low` / `-good`, `budget-essential-heavy`, `budget-wants-heavy`,
  `budget-debt-ratio` (credit payments / income, 35 % = HCSF ceiling), `budget-overcommitted`,
  `budget-unallocated`, `budget-actual-below` (6-month window), `budget-objectives-gap`,
  `budget-precaution-mismatch`. `computeInsights()` takes an optional `budget` input and merges
  them (without it, no budget insight — existing callers/tests unchanged; with no wealth entered
  it returns only the insights of a non-empty budget). They are rendered both in the
  Diversification section and at the bottom of the Budget tab's Vue d'ensemble section — one function, two places; the
  Budget tab's `useMemo` also lists `privacyMode` (params are pre-formatted with `formatEur`).
- Same non-CIF stance as the diversification engine: arithmetic diagnostics and benchmarks
  only, no product recommendation.
