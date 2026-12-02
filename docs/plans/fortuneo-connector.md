# Plan — Fortuneo connector

Status: **proposed** (2026-12-02). Nothing implemented yet.

## Goal
Sync Fortuneo accounts — current/savings balances, **assurance-vie** (supports + fonds euros)
and **PEA / compte-titres** positions — from the native app. Fortuneo sends an SMS code that the
user types in the app.

## What we know (research, 2026-12)
References: the [Woob Fortuneo module](https://gitlab.com/woob/woob/-/tree/master/modules/fortuneo)
(Python, **LGPL-3** — read it to understand the protocol, do not copy code; very active, 8 fixes
on 2026-11-27) and [fortuneo-cli](https://github.com/Romaindujardin/fortuneo-cli) (built on Woob,
validated on a real account 2026-11-17: checking, cash, securities, PEA, positions).

- **Login = OAuth2 + PKCE** against `api.fortuneo.fr` (base URL from
  `https://mabanque.fortuneo.fr/env.json`):
  1. `GET /oauth-pkce/authorize?response_type=code&client_id=…&redirect_uri=https://mabanque.fortuneo.fr/mon-espace&code_challenge=…`
     → redirect whose **URL fragment** holds `session_id`.
  2. `POST /oauth-pkce/authorization-code?session_id=…` form `access_code`, `password`,
     `space=PART`, no redirect follow → `302` whose `Location` fragment holds `code`,
     **or** `403 { error_code: "SCA_REQUESTED", sca_medias, sca_tmp_token, operationId… }`.
  3. SCA: send the OTP (bearer = `sca_tmp_token`, first SMS medium), user types the code, re-POST
     step 2 with `password=<code>`, `authenticationMethod`, `operationId` on the **same**
     `session_id` → `302` with `code`.
  4. `POST /oauth-pkce/token` (`code`, `code_verifier`, `rememberMe=true`, no client secret) →
     access token; then `POST https://mabanque.fortuneo.fr/checkacces` and
     `/oauth/portal-sso` set the portal cookies.
  - Woob notes "Fortuneo asks an SCA at every login and does not remember the device"; it only
    avoids SMS by reusing a still-open session. A comment also mentions a "90d 2fa" — to verify.
- **Data**
  - Checking / savings: REST `api.fortuneo.fr/account-api/v2/accounts/{id}` (balance),
    `/fto-transaction-api/v1/accounts/{id}/transactions`, `/account-api/v2/accounts/{id}/upcoming-transactions`.
  - **Assurance-vie: JSON** on the portal — `/valorisation-assurance-vie/api/life-insurance/accounts/{id}`
    (supports), `/…/{id}/transaction` and `/…/{id}/transaction/{txId}` (history), after
    `/valorisation-assurance-vie/api/security/oauth/sso-module?response_type=token`.
  - Account list and **PEA / CTO positions: still HTML** in Woob
    (`/fr/prive/default.jsp?ANav=1`, `/fr/prive/mes-comptes/pea/…`, `compte-titres-pea/…`, `ppe/…`).

## Phase 0 — spike (before app code)
Standalone Node script replaying the flow on the real account. Answer:
1. **Redirect handling in React Native** — the key risk. Steps 1–3 need the `Location` header /
   URL fragment of a 302 *without following it*. RN's fetch follows redirects on Android (OkHttp)
   and ignores `redirect: 'manual'`; check `response.url` and headers on a dev build. If it can't
   be read, fall back to a **WebView login** (`react-native-webview`): load the real Fortuneo login,
   catch the navigation to `mon-espace#…code=…` in `onShouldStartLoadWithRequest`, then exchange
   the code ourselves (we hold the PKCE verifier). That also gives Fortuneo's own SMS UI and stores
   no password.
2. Token lifetime and whether a refresh token / `rememberMe` lets a later sync skip the SMS
   (store it in the secure store if so).
3. Is there a **JSON account list** and a **JSON securities-positions endpoint**? Crawl the web
   app's JS bundles (as done for TR's `accountPairs`) before porting Woob's HTML parsers.
4. Exact JSON of the life-insurance endpoints: fonds euros representation, ISINs of the UC,
   valuation date, PRU if any.

## Phase 1 — connector (`src/lib/connectors/fortuneo.ts`)
- PKCE helpers (`codeVerifier`, `codeChallenge` — SHA-256 via `expo-crypto` on device; keep
  `src/lib` testable: inject the hash function or stub it in `test/stubs/`).
- Flow: `ftStartLogin(accessCode, password) → { status: 'ok', tokens } | { status: 'sca', handle }`,
  `ftSendSms(handle)`, `ftSubmitSms(handle, code)`, `ftFetchPortfolio(session)`.
- Pure parsers, all exported and tested: `parseAccountList`, `parseAccountApi`,
  `parseLifeInsurance(json)`, `parsePeaPositions(html|json)`, `ftBuildAccounts(...)`.
  Accept several field names, log what is skipped.

Mapping:
| Fortuneo | `AccountType` | content |
|---|---|---|
| compte courant | `courant` | balance |
| livrets | `livret` | balance |
| assurance-vie | `assurance_vie` | UC = holdings (ISIN → classification works); **fonds euros = cash balance** (no ISIN, stays out of the coverage pool, as documented) |
| PEA / PEA-PME | `pea` | positions + cash |
| compte-titres | `cto` | positions + cash |
| PPE / loans | skipped first |

- `externalId` = `fortuneo-<account number>`.
- Cash flows (phase 2): AV `versement` → deposit, `rachat` → withdrawal; PEA/CTO movements if a
  JSON exists. Explicit mapping only, unknown kinds skipped + warning (TR rule). Set
  `cashFlowsSince` only when the full window was fetched.
- PEA ceiling: if the PEA page exposes cumulative deposits, fill `peaDepositsEur`.

## Phase 2 — app integration
- `ConnectorProvider` += `'fortuneo'`, `providers.fortuneo` label, `INTERACTIVE_PROVIDERS`.
- `src/app/ft-connect.tsx` (pattern of `tr-connect.tsx`): access code + password (secure store,
  opt-in), SMS code input with resend, then an **account picker**; pre-untick current/savings when
  an Enable Banking session for Fortuneo exists (EB covers them).
- Debug log via `tracedFetch('fortuneo', …)`; `logAnonymize.ts`: mask access code, account
  numbers, `session_id`, `operationId`, tokens in URLs (`SECRET_PARAMS` += `code`,
  `session_id`, `code_verifier` if they ever appear in a URL), holder names.
- i18n fr/en/de for every `errors.ft_*` and UI string.

## Phase 3 — tests & docs
- `test/fortuneo.test.ts`: PKCE vectors (RFC 7636 example), login with/without SCA on `mockFetch`
  (302 + fragment, 403 SCA_REQUESTED), SMS refused/expired, AV parsing (fonds euros vs UC), PEA
  parsing, account mapping. Fixtures from redacted real responses captured in the spike.
- README + AGENTS.md section "Fortuneo connector" (OAuth/PKCE flow, SCA, where the JSON lives,
  the redirect decision, how to re-derive from the web bundle).

## Risks
- SMS at every sync unless a token survives → manual sync only.
- Woob still scrapes HTML for PEA/CTO: if no JSON is found, those parsers are the fragile part.
- Fortuneo shows the PSD2 "sensitive operation" block when no phone is registered → surface its
  message as is.
