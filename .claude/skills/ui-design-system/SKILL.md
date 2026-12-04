---
name: ui-design-system
description: "Design system of finances-app. Use before creating or restyling any screen or component - FONT / RADIUS / SPACE / TABULAR / CONTENT / TOUCH_MIN / MOTION_MS / SCRIM tokens in src/constants/theme.ts, primitives in src/components/ui.tsx (ListCard, ListRow, GroupHeader, Card onPress, Segmented vs Chips, Pill, withAlpha, EmptyState, ProgressBar, FadeInView), line icons in TabIcons.tsx, accessibility, contrast, or adding an account type and its color (ACCOUNT_TYPE_LABELS / ORDER / COLORS)."
---

# UI design system: tokens, primitives, icons

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Design tokens & shared list primitives (`src/constants/theme.ts`, `src/components/ui.tsx`)
- **No raw `fontSize` / `borderRadius` numbers in screens.** Use `FONT` (`xs` 12, `sm` 13, `md` 15,
  `lg` 17, `xl` 22, `hero` 32) and `RADIUS` (`xs` 4, `sm` 8, `md` 14, `pill`). `SPACE` (4/8/12/16/24)
  is used by the shared primitives; older screens still carry literal paddings. A true circle is
  `RADIUS.pill`, not half its size. SVG text (`fontSize={…}` props in charts) is outside this scale.
- **Amounts** spread `...TABULAR` (`fontVariant: ['tabular-nums']`) in their text style so digits
  keep a fixed width in columns.
- **Lists**: `ListCard` + `ListRow` (title / subtitle / value / valueSub / left / chevron, `last`
  on the final row) and `GroupHeader` (dot + uppercase title + total). Don't re-create local
  `row` / `rowBorder` / `chevron` styles. `Chevron` is the SVG replacement for the `›` glyph.
- **Press feedback**: `ListRow` and `Card onPress={…}` switch to `C.cardAlt` while pressed, chips
  and checkboxes dim. A whole-card link is `<Card onPress>`, not a `Pressable` wrapping a `Card`.
- **`Segmented` vs `Chips`**: `Segmented` switches between *views of the same data* (Net/Brut,
  Valeur/Performance, Barre/Camembert); `Chips` stays for filters, value pickers and the
  `SectionSwitcher`. `Pill` is the tinted badge (period delta); its background is
  `withAlpha(color, 0.14)` — use `withAlpha` instead of hand-written `rgba(...)` literals.
- **`EmptyState`** (icon + text + optional CTA) is the empty state of a whole screen/section; when
  it carries the "add" action, don't also render the regular add button. `Empty` stays for small
  inline "nothing here" lines inside a card.
- **Line icons** for menu rows and empty states live in `TabIcons.tsx` next to the tab icons
  (`connexions`, `sauvegarde`, `affichage`, `langue`, `historique`, `developpeur`, `objectif`,
  `rafraichir`) — same 24 viewBox / stroke 2 style.
- **Screen width**: every screen's scroll `content` style spreads `...CONTENT` (full width, capped
  at `CONTENT_MAX_WIDTH` = 720, centered) so cards and charts don't stretch on web / Electron /
  tablets. New screens must do the same; `SectionSwitcher` aligns its chips on the same column.
- **Touch targets & accessibility**: `Button` / `ListRow` / menu items are ≥ `TOUCH_MIN` (44) high;
  chips and segments are 36 px tall plus `hitSlop`. The primitives set `accessibilityRole`,
  `accessibilityState` (`selected` / `checked` / `disabled` / `expanded`) and labels — a custom
  `Pressable` in a screen must set them itself (icon-only buttons need an `accessibilityLabel`).
- **Motion** uses `react-native-reanimated` (works on web, Babel plugin comes with
  `babel-preset-expo`): `ProgressBar` animates its fill, `FadeInView` fades content in (give it a
  `key` per section to replay). Keep it to `MOTION_MS` (220 ms) transitions; Reanimated follows the
  system "reduce motion" setting by default. `ui.tsx` therefore imports Reanimated — keep it out
  of `src/lib` (the Vitest stubs don't cover it).
- **Modal scrim** is `SCRIM` from `theme.ts`. Figures in the AI screen use `...TABULAR`, not
  `fontFamily: 'monospace'` (kept only for inline code in the Markdown renderer).
- **Contrast**: `textFaint` is tuned to ≥ 4.5:1 on `bg` and `card` in both themes (it carries
  12–13 px text). Re-check the ratio if either palette changes.

## Tab icons & general UI theme
User rule: **all** UI added to this app (icons, screens, charts) must reuse the palette
in `src/constants/theme.ts` (`C`) and the primitives in `src/components/ui.tsx` — never
introduce ad-hoc colors. Tab/section icons are hand-drawn line-style SVGs via
`react-native-svg` (stroke-width 2, round caps, 24 viewBox), tinted by active/inactive
state — see `src/components/TabIcons.tsx`. UI text is in French.

Account types are centralized in `src/lib/types.ts`: adding one means extending
`AccountType` plus `ACCOUNT_TYPE_LABELS` / `ACCOUNT_TYPE_ORDER` / `ACCOUNT_TYPE_COLORS`
(the two `Record<AccountType, …>` maps make `tsc` list exactly what's missing). Every
screen derives from those three, so nothing else needs touching — only `immobilier`
has type-specific behaviour (ownership %). New colors must clear ≥3:1 contrast on the
`#0F172A` / `#0A0A0A` background and stay distinguishable from the existing hues.
