---
name: connector-boursobank
description: "BoursoBank connector of finances-app (unofficial, replays clients.boursobank.com). Use before editing src/lib/connectors/boursobank.ts, src/app/bb-connect.tsx, modules/native-cookies, src/lib/nativeCookies.ts, test/boursobank.test.ts or test/boursoPages.ts - virtual keypad login, web-to-app MFA, account list scraping, trading summary positions, or when Bourso changes its site."
---

# BoursoBank connector

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## BoursoBank connector (`src/lib/connectors/boursobank.ts`, `src/app/bb-connect.tsx`, `modules/native-cookies/`)
Unofficial: replays the customer website `clients.boursobank.com`, protocol taken from
[azerpas/bourso-api](https://github.com/azerpas/bourso-api) (Rust, MIT — re-read its
`src/bourso_api/src/client/` when Bourso breaks something; it gets fixed there fast). Markup
and JSON checked against a real account on 2026-12-02. Native only (CORS), interactive like
Trade Republic (`INTERACTIVE_PROVIDERS`, `errors.bb_2fa_requise` from `runConnector`).

- **Login** (`bbLogin`): `GET /connexion/` returns a 551-byte page that sets
  `document.cookie="__brs_mit=<hex>; domain=.clients…"` and reloads; **every later request needs
  that cookie** (checked: without it, even the keypad returns the cookie page again). The second
  `GET /connexion/` sets the session cookie `brsxd_secure` (6 h) and holds `form[_token]`. Then
  `GET /connexion/clavier-virtuel?_hinclude=1` (10 `data-matrix-key` buttons with base64 SVG
  digits + `$("[data-matrix-random-challenge]").val("…")`), then multipart
  `POST /connexion/saisie-mot-de-passe` (password = keys joined by `|`), then `GET /`:
  `href="/se-deconnecter"` = logged in, `/securisation` = app approval needed. The web client
  also calls `POST /connexion/login-status` (identifier pre-check): not needed, bourso-api skips it.
- **Why a native module.** On Android, RN's `fetch` is OkHttp with a cookie jar backed by the
  WebView `CookieManager`; its `BridgeInterceptor` **replaces** a hand-written `Cookie` header as
  soon as the jar has a cookie for the host (it has `brsxd_secure` after step 2). `credentials:
  'omit'` disables the jar (`NetworkingModule.kt`: `CookieJar.NO_COOKIES`) but OkHttp still
  follows redirects silently, so cookies set on a 302 (login, MFA) would be lost. Hence
  `modules/native-cookies` (local Expo module, autolinked from `./modules` by
  `expo-modules-autolinking`, compiled by `expo prebuild`): `setCookie(url, cookie)` writes into
  `CookieManager` / `HTTPCookieStorage.shared`, and the system jar handles everything else,
  redirects included. JS side: `src/lib/nativeCookies.ts` (`requireOptionalNativeModule`, so an
  old build gets `errors.module_cookies_absent` instead of a crash). Don't hand-roll `Cookie`
  headers for Bourso.
- **Redirects are followed by the platform**: judge results on the final page (logout link,
  error text "Identifiant ou mot de passe invalide"), never on a 302 status like bourso-api does.
- **Keypad**: digits are recognised by an FNV-1a hash of the base64 SVG (`KEYPAD_DIGITS`); only
  the order changes between page loads. An unknown image or a count ≠ 10 throws
  `errors.bb_clavier_inconnu` — fail loud, never type a guessed password. To refresh the table,
  hash the 10 `src` payloads of a live keypad (public page, no login needed).
- **MFA** (`bbAwaitMfa`): only "web to app" (`brs-otp-webtoapp`; SMS/e-mail are being retired by
  Bourso). `/securisation/validation` holds `data-strong-authentication-payload` (HTML-escaped
  JSON → `challenges[0].parameters.formScreen.actions.check.api.params.{resourceId,formState}`),
  `BRS_CONFIG` and a `form[_token]`. Start: `POST {API_URL}/fr-FR/_user_/_{USER_HASH}_/session/
  challenge/startwebtoapp/{otpId}`; poll `…/session/challenge/checkwebtoapp/{otpId}` (no
  `/fr-FR`) until `success: true`, then form-POST `form[_token]` to `/securisation/validation`.
  Not exercised on the real account yet (the device was trusted): the shapes come from bourso-api.
- **Accounts**: `GET /dashboard/liste-comptes?rumroute=dashboard.new_accounts&_hinclude=1`. Each
  `<ul data-summary-{bank,savings,trading,loan,cashbacklist}>` panel holds
  `<a href="/compte/<kind>/<32-hex>/">` items (label / balance / sub-label spans). Promo tiles
  (overdraft, personal loan) have no `/compte/` link; accounts of other banks aggregated by
  Bourso carry another sub-label (or a `/budget/compte/` link) and are skipped. Seen kinds:
  `cav`, `ord`; `pea`, `epargne/*` come from bourso-api. Loans are skipped (no schedule).
- **Positions**: `GET {API_URL}/_user_/_{USER_HASH}_/trading/accounts/summary/{id}?_host=
  tradingboard.boursobank.com&position=ACCOUNTING&responseFormat=true` (cookies only, no bearer) →
  array of `{ id: 'account' | 'positions' | 'liquidations' }`. Money fields are
  `{ value, decimals, currency }` with `value` already the real number (`total = cash +
  valuation`). Positions **include `isin`** (no symbol→ISIN lookup needed), `symbol` (Bourso code),
  `quantity`, `last`, `buyingPrice` (PRU), `amount`. `account.contribution` = cumulative
  deposits → `peaDepositsEur` for a PEA; `account.activationDate` → `ExternalAccount.openingDate`
  (persisted only when the account has none). A line without a euro price is skipped with a
  warning, never valued at 0 (a real 0 `last`, e.g. a delisted stock, is kept).
  `account.reference` is the account number: never log or store it.
- A failed summary leaves that account out of the result (its stored data is not overwritten)
  and adds a warning. `bb-connect.tsx` shows an account picker before persisting; accounts already
  synced by an Enable Banking connection whose institution matches /bourso/ are pre-unticked
  (courant / livret only); the unticked `externalId`s are kept in the secret blob
  (`{ clientNumber, password?, excludedIds }` — password only if "remember" is ticked).
- Debug log: `tracedFetch('boursobank', …)`; `logAnonymize` masks `/_user_/_<hash>_/` and 32-hex
  account ids (plus `clientNumber` / `userHash` / `accountKey` JSON keys).
- Tests: `test/boursobank.test.ts` + `test/boursoPages.ts` (redacted real markup; the keypad
  SVGs are the real images so the hash table is tested end to end).
