---
name: connector-fortuneo
description: "Fortuneo connector of finances-app (unofficial, replays mabanque.fortuneo.fr). Use before editing src/lib/connectors/fortuneo.ts, src/app/ft-connect.tsx, tools/fortuneo-probe.mjs or fortuneo tests - OAuth PKCE + SMS login, Equipment GraphQL query, life insurance / PER, PEA / CTO portfolio, or when Fortuneo changes its protocol."
---

# Fortuneo connector

Area notes split out of `AGENTS.md`, whose cross-cutting rules (privacy mode, `useStyles`, i18n, `tracedFetch`, tests) still apply. Update this file in the same commit when the code it describes changes.

## Fortuneo connector (`src/lib/connectors/fortuneo.ts`, `src/app/ft-connect.tsx`)
Unofficial: it replays the **web customer area** (`mabanque.fortuneo.fr`). Native-only (CORS),
SMS code at every login → listed in `INTERACTIVE_PROVIDERS`, `runConnector` throws
`errors.ft_sms_requis`, the Connexions screen shows "Reconnecter" → `ft-connect`.

**Verified on a real account (2026-12-02, `tools/fortuneo-probe.mjs`)**: the whole login (302 +
`#session_id`, 403 SCA with `error: 'access_denied'` + `error_code: 'SCA_REQUESTED'` and media
`{ priority, type_media, numero_masque, numero_crypte }`, OTP 200, 200 + `Location` with the
code, token 200) and the `Equipment` query. The token body is `{ access_token, expires_in,
firstAccess, previousAuthenticationDate, accessCode, firstname, surname }`, but the data calls
work with the cookies alone (`session_id`, `browserUuid`, `Domain=.fortuneo.fr`, `Max-Age=900`:
a session lasts 15 min, enough for one sync). Balances are **decimal strings** (`"812.40"`) and
`id` ≠ `accountNumber`. That account had only a current account and two livrets: the
life-insurance and market-portfolio payloads are **still unverified** (tests pin the real shapes
in `fortuneo.test.ts` › "forme réelle"). The probe reads password and SMS code without echo —
keep it that way (readline echoes keystrokes even when paused, hence the close/raw-mode/reopen).

**How to re-derive the protocol.** The web app is a module-federation shell: `/mon-espace` loads
`mabanque.assets.fortuneo.fr/assets/index-*.js`, which lists one `remoteEntry.live.js` per
feature (`front-authentication`, `front-account-items`, `front-life-valuation`,
`front-trading-portfolio`…). Crawl every remote and its `./X.js` chunks (≈ 770 files, 60 MB) and
grep: login is in `front-authentication` (search `oauth-pkce`), the account list in
`front-account-items` (GraphQL documents are plain strings: search `query Equipment`), the
life-insurance client in `front-life-valuation` (`LIFE_INSURANCE_API`), positions in
`front-trading-portfolio` (`/v2/accounts/{accountId}/portfolio`). `env.json` on the portal holds
the gateway (`apigeeUrl`) and the public `apigeeApiKey`. Never probe the login endpoints with fake
credentials — use `tools/fortuneo-probe.mjs` on a real account (it prints response *shapes* only).

**Login** (all on `apigeeUrl`, `apikey` header everywhere):
1. `GET /oauth-pkce/authorize?client_id=<apikey>&response_type=code&code_challenge_method=S256&
   code_challenge=…&redirect_uri=https://mabanque.fortuneo.fr/mon-espace&error_uri=…` →
   redirect whose **fragment** carries `session_id`. RN follows redirects whatever `redirect`
   says, so `authorize()` reads `Location` (Node/web) **or** `res.url` (native).
2. `POST /oauth-pkce/authorization-code?session_id=…`, form `access_code`, `password`,
   `space=PART`. The web client gets **200 + `Location`** (not a 302) whose fragment or query
   holds `code`; errors come as `#error=` or a JSON `error_code` / `error_description`
   (`access_denied`, `password_expired`, `invalid session_id`, `FINGERPRINT_NOT_FOUND`).
   **403 `{ sca_tmp_token, operationId, sca_medias: [{ numero_crypte, numero_masque, type_media }] }`**
   = SMS required.
3. `POST /security/operation/otp` (Bearer `sca_tmp_token`, JSON `{ operationId, valueMedia:
   numero_crypte, typeMedia, template: 'FTOFROTP' }`), then step 2 again on the **same**
   `session_id` with `password=<SMS code>`, `authenticationMethod=<type_media>`, `operationId`.
4. `POST /oauth-pkce/token` (form `code`, `code_verifier`, `client_id=<apikey>`, `grant_type`,
   `redirect_uri`, `rememberMe`). The session is **cookies only** (no bearer): `FtSession` keeps
   its own jar (Node/tests) on top of the native one.
- `code_challenge` is **standard base64 with padding** (`btoa`), not base64url: the server
  compares what the web client sends, so we mirror it (test pins the RFC 7636 vector).

**Data** (JSON, same cookies + `apikey`):
- Accounts: `POST /account-items-bff/graphql`, query `Equipment` (`financialPortfolio.
  {lifeInsurance, retirementSavingsPlan, shareSavingsPlan, ordinarySecurities, cash}`,
  `banking.{current, savings}`; each `accounts { id label accountNumber type { value } balance }`).
  The web query uses `@defer`; ours doesn't (plain JSON). Fields are written **inline in every
  group, no fragment** — the exact shape the probe validated. A first version used a guessed
  `fragment Acc on Account`: the schema has no such type, and the server answers a GraphQL
  validation error with **HTTP 400** + `errors` (not 200), so every sync died on "HTTP 400" and
  the "retry without fragment" fallback never ran. Don't put back a fragment or any field the
  web bundle doesn't send. `graphql()` logs the `errors[].message` of any response and throws
  `errors.ft_requete_refusee` with the first one (400, or 200 with `data: null`); partial
  errors with data are only logged. Loans and external accounts are skipped.
- Life insurance / PER: `GET /life-insurance/v1/accounts/{id}` → `estimatedBalance`,
  `paymentsCumulativeAmount`, `contractsFinancialInstrumentsList[]` (`valued`, `unitsNumber`,
  `unitCostPrice`, `estimatedBalance`, `financialInstrument { isinCode, netAssetValue,
  isEuroFund, isScpi }`). Fonds euros → `cashBalanceEur`; a line not yet valued becomes one
  unit at its estimated balance; any remaining gap to `estimatedBalance` is added to cash so the
  account total matches Fortuneo.
- PEA / CTO: `GET /market-account/v2/accounts/{id}/portfolio`. **Only verified shape**: the
  per-instrument widget reads `holdings[].settlement` (`CASH` / `DSO` = SRD), `.quantity`,
  `.unitCostPrice`. ISIN / name / price field names are guesses — `parseMarketPortfolio` accepts
  several, merges CASH+DSO (weighted PRU), logs and counts what it skips
  (`errors.ft_positions_ignorees`). Lines with an ISIN get `priceSource: 'yahoo'` (prices move
  between SMS logins); without a price in the payload the PRU is a `priceIsEstimate` fallback.
  Cash = the account named by GraphQL `accountAdditionalInfos(accountId) { associatedCashAccount }`,
  absorbed into the envelope; an unmatched `cash` account is emitted on its own as `cto`.
- A detail call that fails → the account is **not emitted** (warning `errors.ft_detail_indisponible`)
  so `persistExternalAccounts` leaves its holdings alone. Keep that: emitting it with no holdings
  would delete them.
- `externalId` = `fortuneo-<accountNumber>`. UC lines carry `sourceKey` `fortuneo-uc:<isin>`.
- Account picker: unticked `externalId`s are saved in the connection secret (`excluded`) and
  reused at the next login; with an Enable Banking account whose institution matches /fortuneo/
  current + savings are unticked by default. The password is stored only if the user ticks
  "Mémoriser".
- Log: every call goes through `tracedFetch('fortuneo', …)`. `redactUrl` masks `session_id`,
  `code_challenge`, `code_verifier`, `client_id` (also in a `#fragment`); `ACCOUNT_KEYS` covers
  `access_code`, `contractNumber`, `associatedCashAccount`, `numero_crypte` / `numero_masque`,
  `operationId`, `sca_tmp_token`. A bare `code=` is **not** masked (DVF commune codes use it);
  the OAuth code never appears in a logged URL.
- Not done yet (plan phase 2): cash flows (AV versements/rachats, PEA movements) and the PEA
  ceiling — no JSON endpoint identified for them in the bundle.
