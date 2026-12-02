# Plan — BoursoBank connector

Status: **proposed** (2026-12-02). Nothing implemented yet.

## Goal
Sync BoursoBank accounts like Trade Republic: account list, balances, and **positions with
PRU** for PEA / CTO (and assurance-vie if exposed), from inside the native app, with the
user approving the login in the BoursoBank app when Bourso asks for it.

## What we know (research, 2026-12)
Reference implementation: [azerpas/bourso-api](https://github.com/azerpas/bourso-api)
(Rust, **MIT**, ~100★, maintained — last fixes 2026-11-22/23: login redirect chain, fraud-
pedagogy consent page, UA bump). We port the *protocol*, not the code.

- Base URL `https://clients.boursobank.com`. Website session = cookies.
- **Login**
  1. `GET /connexion/` twice: the first response body carries `__brs_mit=<value>;`, which must be
     set as a cookie (plus a "domain migration" cookie) before the second call returns the
     `form[_token]`.
  2. `GET /connexion/clavier-virtuel?_hinclude=1` → virtual keypad: 10 `<button
     data-matrix-key="ABC">` each with a base64 SVG digit, plus `data-matrix-random-challenge`.
     The password is sent as the sequence of matrix keys (`|`-joined); digits are recognised by
     comparing the SVG data URI against a known table.
  3. `POST /connexion/saisie-mot-de-passe` (multipart): `form[clientNumber]`, `form[password]`
     (matrix keys), `form[matrixRandomChallenge]`, `form[_token]`, `form[ajx]=1`,
     `form[fakePassword]`, `form[passwordAck]`, `form[platformAuthenticatorAvailable]`.
  4. `GET /` → logged in if it contains `href="/se-deconnecter"`; redirect to `/securisation`
     = MFA required. Since 2026-10 there may also be an identity-selection step (accounts
     shared between several people) and a consent page — see bourso-api #97, #99, #103.
- **MFA** (new IP / device): `GET /securisation` then `/securisation/validation`. Only
  **web-to-app** (push approved in the Bourso app) is still used — SMS/e-mail are being retired
  (Jan 2026). The page holds a `brs-config` (→ `api_url`, `user_hash`), an `otp_id` and a
  `formState`; `POST {api_url}/fr-FR/_user_/_{user_hash}_/session/challenge/<start>/<otp_id>`
  starts it, then a check endpoint is polled until approved, then the form is validated.
- **Accounts**: `GET /dashboard/liste-comptes?rumroute=dashboard.new_accounts&_hinclude=1`
  (HTML). Each account is a link `/compte/<kind>/<32-hex id>/` (`cav`, `epargne/ldd`, `pea`, …)
  with name and balance; bourso-api classifies them Banking / Savings / Trading / Loans.
- **Positions**: JSON
  `{api_url}/_user_/_{user_hash}_/trading/accounts/summary/{accountId}?_host=tradingboard.boursobank.com&position=ACCOUNTING&responseFormat=true`
  → items `id: "account"` (cash/valuation) and `id: "positions"` with `symbol` (Bourso code such
  as `1rTCW8`, **not an ISIN**), `label`, `quantity`, `buyingPrice`, `last`, `amount`,
  `gainLoss`…
- **Movements**: CSV export, `POST /budget/exporter-mouvements` guarded by a CSRF token read from
  `/mon-budget/generate`.

## Phase 0 — spike (do this before writing app code)
A standalone Node script (scratchpad, not committed), as the TR section of AGENTS.md recommends,
replaying login → MFA → accounts → summary against the real account. Answer:
1. Exact JSON of the trading summary: cash field, is an **ISIN** anywhere (else: how to map the
   Bourso symbol → ISIN; candidate: the public quote page `boursorama.com/bourse/.../cours/<symbol>/`
   which shows the ISIN — fetch once per symbol, cache on the holding).
2. Do **assurance-vie** (BoursoBank Vie) contracts appear in `liste-comptes`, with which URL kind,
   and is there a positions endpoint for them? Same for PEA-PME and loans.
3. After one approved MFA, how long does the session / device trust last? Can a later sync skip
   MFA (same IP)? On mobile data the IP changes → expect MFA often.
4. **React Native cookie handling** — the key technical risk. `__brs_mit` must be *injected* as a
   cookie. On Android, RN's fetch uses OkHttp with a CookieJar backed by the WebView
   `CookieManager`, and OkHttp's `BridgeInterceptor` *replaces* a hand-written `Cookie` header
   when the jar has cookies for the host. Verify on a dev build; options if it fails:
   - a) `@react-native-cookies/cookies` (`CookieManager.set`) — new native dep, new build;
   - b) **WebView login** (`react-native-webview`): the user logs in on Bourso's real page (keypad
     and MFA handled by Bourso, no password stored, immune to keypad changes), then the JSON
     calls reuse the shared cookie store (`sharedCookiesEnabled` on iOS). Heavier UX but most
     robust. Decide after the spike.

## Phase 1 — connector (`src/lib/connectors/boursobank.ts`)
Pure, exported, unit-tested parsers:
- `extractBrsMitCookie(html)`, `extractFormToken(html)`, `extractChallenge(html)`,
  `extractKeypad(html) → string[10]` (digit → matrix key). Keep the digit table as a **hash of
  each SVG** (not 10 base64 blobs); an unknown SVG throws a clear error (`errors.bb_clavier_inconnu`)
  — fail loud, like the APK signing script.
- `passwordToKeys(keys, password)` (digits only, else `errors.bb_mot_de_passe_invalide`).
- `extractBrsConfig(html) → { apiUrl, userHash }`, `extractOtpParams(html)`.
- `parseAccountList(html) → BbAccount[]` (id, name, balance, kind from the URL).
- `parseTradingSummary(json) → { cashEur, positions[] }` — accept several field names and log
  what it skips (lesson from TR's `instrumentId` bug).
- `bbBuildAccounts(...) → ExternalAccount[]`.

Flow functions mirroring TR (`trInitiateLogin` / `trAwaitApproval`):
`bbLogin(clientNumber, password) → { status: 'ok' } | { status: 'mfa', handle }`,
`bbStartMfa(handle)`, `bbAwaitMfa(handle, { intervalMs, timeoutMs })`, `bbFetchPortfolio()`.

Mapping:
| Bourso | `AccountType` |
|---|---|
| `cav` (compte courant) | `courant` |
| `epargne/*` (livret, LDD…) | `livret` |
| `pea`, `pea-pme` | `pea` |
| `ord` (compte-titres) | `cto` |
| assurance-vie (spike) | `assurance_vie` |
| loans | skipped (the app's `Loan` model needs a schedule; later) |

- `externalId` = `boursobank-<32-hex id>` (stable → `persistExternalAccounts` updates in place).
- Holdings: `quantity`, `unitPriceEur = last`, `buyPriceEur = buyingPrice`, `isin` from the
  summary or the cached symbol→ISIN lookup, `symbol` = Bourso code.
- Cash flows: **phase 2**, from the CSV export, explicit label mapping only; unknown labels are
  skipped and counted in a warning (same rule as TR: never guess).

## Phase 2 — app integration
- `types.ts`: `ConnectorProvider` += `'boursobank'`; i18n `providers.boursobank`.
- `connectors/index.ts`: add to `INTERACTIVE_PROVIDERS`; `runConnector` throws
  `errors.bb_2fa_requise` like TR (sync only from the connect screen).
- `src/app/bb-connect.tsx` (pattern of `tr-connect.tsx`): client number + password (secure store,
  "remember" toggle), "Validez la connexion dans l'app BoursoBank" waiting state with resend and
  timeout, then an **account picker** before persisting.
- **Overlap with Enable Banking**: if an EB session for Boursorama exists, the picker pre-unticks
  current/savings accounts so they aren't counted twice; investment accounts ticked. Persist the
  choice in the connection (secure creds blob or a non-secret `Connection` field).
- `connections.tsx`: new entry + "Synchroniser" opening `bb-connect`.
- Debug log: use `tracedFetch('boursobank', …)` for every call. `logAnonymize.ts`: mask the client
  number, the `_user_/_<hash>_` path segment, the 32-hex account ids (`maskMiddle`), account
  holder names. Add tests in `test/logAnonymize.test.ts`.
- i18n: all `errors.bb_*` / UI keys in fr, en, de.

## Phase 3 — tests & docs
- `test/boursobank.test.ts` + `test/boursoPages.ts` (synthetic HTML built from **redacted real
  markup** captured in the spike, like `justetfPages.ts`): keypad decoding, password mapping,
  account list parsing, summary parsing, full login/MFA/positions flow on `mockFetch`, error
  paths (unknown SVG, bad password, MFA timeout). Keep coverage ≥ 90 %.
- README (connectors list, setup) and an AGENTS.md section "BoursoBank connector" (protocol
  summary, where to re-derive it: bourso-api + browser devtools, the cookie decision, the
  symbol→ISIN mapping).

## Risks
- Unofficial and against Bourso's expectations: login/markup changes break it (bourso-api needed
  ~6 fixes in 2026). Fail loud with a clear warning, never value lines at 0.
- MFA on each IP change → in practice an interactive sync, like TR.
- Storing the bank password (if headless) — secure store only, opt-in; WebView option avoids it.
