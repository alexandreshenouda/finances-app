---
name: real-estate-loans
description: "Real estate and loans in finances-app. Use before editing src/lib/realestate.ts (loanStats, loanPhases, loanSchedule, loanBalanceAt, stepped payments), Loan / Property types, LoanCard, loan-form.tsx, LoansSection, RealEstateSection, property/[id].tsx, consoDebtEur, or the DVF local valuation (src/lib/prices/localValuation.ts)."
---

# Real estate, loans and local valuation

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Loans: immo (attached to a Property) vs conso (no property)
`Loan.propertyId` is now **optional** — absent means a standalone "prêt conso". The
**Emprunts** section of the Patrimoine tab (`src/components/sections/LoansSection.tsx`) lists
both kinds; the shared
rendering (progress, stats, phases, schedule chart) lives in
`src/components/LoanCard.tsx`, reused as-is by the property detail screen — don't
duplicate that card again. `loan-form.tsx` only shows the attachment picker
(bien/conso) when opened without a `propertyId` param (i.e. from the Emprunts section);
opened from a property, attachment stays fixed to that property (no functionality was
removed from the real-estate flow). Conso debt is deducted from net worth via
`consoDebtEur()` regardless of the "show real estate" toggle.

Loans also support stepped/tiered payments (`Loan.steps`, `mensualités échelonnées`,
with deferral) in addition to constant monthly payments — see `realestate.ts`
(`loanStats`, `loanPhases`, `loanSchedule`) which simulates month-by-month rather than
closed-form.

## Local property valuation: DVF freshness (`src/lib/prices/localValuation.ts`)
`dvf-api.data.gouv.fr/commune/<insee>` returns a monthly series that lags by several months and
is only republished twice a year, so refreshing a local estimate usually returns **the same
value** — that is not a failure. `LocalEstimate.dataThrough` (last `YYYY-MM` of the series used)
and `computedAt` are shown under the chart on the property screen so a refresh is visible even
when the figure does not move. The request is in the debug log (tag `immobilier`).
