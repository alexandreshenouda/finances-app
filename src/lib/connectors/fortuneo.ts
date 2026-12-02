/**
 * Connecteur Fortuneo — API NON OFFICIELLE, dérivée du code de l'espace client web
 * (`mabanque.fortuneo.fr`, application « module federation » dont chaque brique est un
 * `remoteEntry.live.js` sur `mabanque.assets.fortuneo.fr`). Voir AGENTS.md pour la façon de
 * re-dériver le protocole quand Fortuneo le change.
 *
 * Connexion (remote `front-authentication`) — OAuth2 + PKCE sur `api.fortuneo.fr`, sans secret
 * client (le `client_id` est la clé `apigeeApiKey` publique de `env.json`) :
 *  1. `GET /oauth-pkce/authorize?…&code_challenge=…` → redirection vers l'espace client dont le
 *     FRAGMENT porte `session_id`.
 *  2. `POST /oauth-pkce/authorization-code?session_id=…` (formulaire `access_code`, `password`,
 *     `space=PART`) → `Location` portant `code` (fragment ou requête), **ou** 403
 *     `{ sca_tmp_token, operationId, sca_medias }` : authentification forte exigée.
 *  3. SMS : `POST /security/operation/otp` (Bearer `sca_tmp_token`, gabarit `FTOFROTP`), puis
 *     même POST qu'en 2 avec `password=<code SMS>`, `authenticationMethod`, `operationId`.
 *  4. `POST /oauth-pkce/token` (`code`, `code_verifier`) : la session est portée par des
 *     COOKIES (`withCredentials`) ; les appels suivants n'envoient que l'en-tête `apikey`.
 *
 * Données (toutes en JSON, sur la même passerelle) :
 *  - liste des comptes et soldes : GraphQL `account-items-bff/graphql`, requête `Equipment` ;
 *  - assurance-vie / PER : `life-insurance/v1/accounts/{id}` (supports, ISIN, parts, PRU, fonds
 *    euros signalé par `isEuroFund`) ;
 *  - PEA / compte-titres : `market-account/v2/accounts/{id}/portfolio` — forme de la réponse
 *    déduite d'un seul écran (position d'un titre : `holdings[].settlement/quantity/
 *    unitCostPrice`) : le lecteur accepte plusieurs noms de champ et journalise ce qu'il ignore.
 *
 * Contraintes : application native uniquement (CORS dans un navigateur), un code SMS à chaque
 * connexion (Fortuneo ne mémorise pas l'appareil) → pas de synchronisation silencieuse.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { logDebug, logDebugError, tracedFetch } from '../debugLog';
import i18next from '../i18n';
import type { AccountType } from '../types';
import type { ExternalAccount, ExternalHolding } from './types';

const TAG = 'fortuneo';

export const FT_PORTAL = 'https://mabanque.fortuneo.fr';
/** Passerelle par défaut, si `env.json` est injoignable. */
const DEFAULT_GATEWAY = 'https://api.fortuneo.fr';
/** URL de retour OAuth de l'espace client (même valeur à `authorize` et à `token`). */
const REDIRECT_URI = `${FT_PORTAL}/mon-espace`;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
/** Gabarit du SMS d'authentification forte à la connexion (repris du client web). */
const OTP_TEMPLATE = 'FTOFROTP';

// ─── PKCE ────────────────────────────────────────────────────────────────────

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 standard (avec `=`), sans dépendre de `btoa` (absent de certains moteurs JS). */
export function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

function randomBytes(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(bytes);
  for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256);
  return bytes;
}

/** `code_verifier` : 64 caractères hexadécimaux (sous-ensemble « unreserved » de la RFC 7636). */
export function ftCodeVerifier(bytes: Uint8Array = randomBytes(32)): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * `code_challenge` S256. Le client web l'encode en base64 STANDARD (`btoa`, avec `+`, `/` et
 * `=`), pas en base64url comme le prévoit la RFC 7636 : le serveur compare ce qu'il reçoit, on
 * reproduit donc le client web à l'identique.
 */
export function ftCodeChallenge(verifier: string): string {
  return base64(sha256(new TextEncoder().encode(verifier)));
}

// ─── Session HTTP (cookies) ──────────────────────────────────────────────────

/** Découpe un en-tête `set-cookie` replié (RN joint les valeurs par « , », les dates en ont une). */
export function splitSetCookie(header: string): string[] {
  return header.split(/,(?=\s*[A-Za-z0-9_.!#$%&'*+^`|~-]+=)/).map((s) => s.trim()).filter(Boolean);
}

function readSetCookies(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const list = typeof h.getSetCookie === 'function' ? h.getSetCookie() : [];
  if (list.length > 0) return list;
  const joined = res.headers.get('set-cookie');
  return joined ? splitSetCookie(joined) : [];
}

export interface FtEnv {
  gateway: string;
  apiKey: string;
}

/**
 * Session Fortuneo. Les cookies sont tenus À LA MAIN en plus du cookie jar natif : sur
 * Android/iOS le système les gère déjà (et prime), mais en Node (script de test, Vitest) il
 * n'y en a pas. Les deux coexistent sans conflit, les valeurs étant les mêmes.
 */
export class FtSession {
  readonly cookies = new Map<string, string>();
  constructor(readonly env: FtEnv, readonly verifier: string) {}

  storeCookies(res: Response): void {
    for (const raw of readSetCookies(res)) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      // Cookie expiré (déconnexion) : on l'oublie.
      if (/max-age=0\b/i.test(raw) || value === '' || value === "''") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  cookieHeader(): string | undefined {
    if (this.cookies.size === 0) return undefined;
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async fetch(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
    const url = path.startsWith('http') ? path : `${this.env.gateway}${path}`;
    const cookie = this.cookieHeader();
    const res = await tracedFetch(TAG, url, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json, text/plain, */*',
        Origin: FT_PORTAL,
        Referer: `${FT_PORTAL}/`,
        'User-Agent': USER_AGENT,
        apikey: this.env.apiKey,
        ...(cookie ? { Cookie: cookie } : {}),
        ...init.headers,
      },
    });
    this.storeCookies(res);
    return res;
  }
}

/** Configuration publique de l'espace client (passerelle + clé d'API, qui sert aussi de `client_id`). */
export async function ftLoadEnv(): Promise<FtEnv> {
  const res = await tracedFetch(TAG, `${FT_PORTAL}/env.json`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(i18next.t('errors.ft_http', { status: res.status }));
  const json = (await res.json().catch(() => null)) as { apigeeUrl?: string; apigeeApiKey?: string } | null;
  if (!json?.apigeeApiKey) throw new Error(i18next.t('errors.ft_format_inattendu'));
  return { gateway: (json.apigeeUrl || DEFAULT_GATEWAY).replace(/\/+$/, ''), apiKey: json.apigeeApiKey };
}

// ─── Connexion ───────────────────────────────────────────────────────────────

/** Paramètres d'une URL, fragment ET requête confondus (Fortuneo utilise les deux). */
export function urlParams(url: string | null | undefined): URLSearchParams {
  const out = new URLSearchParams();
  if (!url) return out;
  const hashAt = url.indexOf('#');
  const queryAt = url.indexOf('?');
  const query = queryAt >= 0 ? url.slice(queryAt + 1, hashAt > queryAt ? hashAt : undefined) : '';
  const hash = hashAt >= 0 ? url.slice(hashAt + 1) : '';
  for (const part of [query, hash]) new URLSearchParams(part).forEach((v, k) => out.set(k, v));
  return out;
}

export interface FtScaMedia {
  /** Numéro chiffré renvoyé tel quel à l'envoi de l'OTP. */
  value: string;
  /** Numéro masqué, affichable (« 06 •• •• •• 12 »). */
  masked: string;
  /** `SMS`, … (renvoyé comme `authenticationMethod`). */
  type: string;
}

export interface FtScaHandle {
  session: FtSession;
  sessionId: string;
  accessCode: string;
  operationId: string;
  scaToken: string;
  medias: FtScaMedia[];
  media: FtScaMedia;
}

export type FtLoginResult = { status: 'ok'; session: FtSession } | { status: 'sca'; handle: FtScaHandle };

/** Codes d'erreur métier connus du client web, traduits pour l'utilisateur. */
function loginError(code: string | undefined, status: number, sms = false): Error {
  switch (code) {
    case 'access_denied':
    case 'invalid_grant':
    case 'invalid_credentials':
      return new Error(i18next.t(sms ? 'errors.ft_code_refuse' : 'errors.ft_identifiants_refuses'));
    case 'password_expired':
      return new Error(i18next.t('errors.ft_mot_de_passe_expire'));
    case 'FINGERPRINT_NOT_FOUND':
      return new Error(i18next.t('errors.ft_empreinte_requise'));
    case 'invalid session_id':
    case 'session_expired':
      return new Error(i18next.t('errors.ft_session_expiree'));
    default:
      return new Error(i18next.t('errors.ft_connexion_http', { status, code: code ?? '—' }));
  }
}

async function readJson(res: Response): Promise<any> {
  const text = await res.text().catch(() => '');
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Étape 1 : ouvre une session d'autorisation et récupère son `session_id`. */
async function authorize(session: FtSession): Promise<string> {
  const qs = [
    `client_id=${encodeURIComponent(session.env.apiKey)}`,
    'response_type=code',
    'code_challenge_method=S256',
    `code_challenge=${encodeURIComponent(ftCodeChallenge(session.verifier))}`,
    `redirect_uri=${encodeURIComponent(REDIRECT_URI)}`,
    `error_uri=${encodeURIComponent(REDIRECT_URI)}`,
  ].join('&');
  // `manual` : en Node/web on lit le `Location` de la 302 ; sur Android/iOS la redirection est
  // suivie quoi qu'il arrive et le `session_id` se lit dans l'URL finale (`res.url`).
  const res = await session.fetch(`/oauth-pkce/authorize?${qs}`, { redirect: 'manual' });
  const sessionId =
    urlParams(res.headers.get('location')).get('session_id') ?? urlParams(res.url).get('session_id');
  if (!sessionId) {
    logDebugError(TAG, `authorize → HTTP ${res.status}, pas de session_id (url=${res.url ? 'oui' : 'non'})`);
    throw new Error(i18next.t('errors.ft_session_introuvable'));
  }
  return sessionId;
}

/** Échange le code d'autorisation contre la session (cookies). */
async function exchangeCode(session: FtSession, code: string): Promise<void> {
  const res = await session.fetch('/oauth-pkce/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      rememberMe: 'false',
      client_id: session.env.apiKey,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
      code_verifier: session.verifier,
    }).toString(),
  });
  if (!res.ok) {
    const body = await readJson(res);
    throw loginError(body?.error ?? body?.error_code, res.status);
  }
  logDebug(TAG, `token → HTTP ${res.status}, ${session.cookies.size} cookie(s)`);
}

/**
 * POST des identifiants (mot de passe, ou code SMS avec `sca`). Renvoie le code d'autorisation,
 * ou la demande d'authentification forte.
 */
async function postCredentials(
  session: FtSession,
  sessionId: string,
  accessCode: string,
  password: string,
  sca?: { operationId: string; media: FtScaMedia }
): Promise<{ code: string } | { sca: Omit<FtScaHandle, 'session' | 'sessionId' | 'accessCode'> }> {
  const form: Record<string, string> = { access_code: accessCode, password, space: 'PART' };
  if (sca) {
    form.authenticationMethod = sca.media.type;
    form.operationId = sca.operationId;
  }
  const res = await session.fetch(`/oauth-pkce/authorization-code?session_id=${encodeURIComponent(sessionId)}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });

  // Succès : le client web reçoit un 200 avec un en-tête `Location` ; une 302 (Node) ou une
  // redirection déjà suivie (natif, `res.url`) portent le même code.
  const location = res.headers.get('location');
  for (const candidate of [location, res.url]) {
    const params = urlParams(candidate);
    const code = params.get('code');
    if (code) return { code };
    const err = params.get('error');
    if (err) throw loginError(err, res.status, !!sca);
  }

  const body = await readJson(res);
  if (res.status === 403 && body?.error_code !== 'FINGERPRINT_NOT_FOUND' && body?.sca_tmp_token) {
    const medias: FtScaMedia[] = (Array.isArray(body.sca_medias) ? body.sca_medias : []).map((m: any) => ({
      value: String(m?.numero_crypte ?? ''),
      masked: String(m?.numero_masque ?? ''),
      type: String(m?.type_media ?? 'SMS'),
    }));
    if (medias.length === 0) throw new Error(i18next.t('errors.ft_aucun_telephone'));
    return {
      sca: { operationId: String(body.operationId ?? ''), scaToken: String(body.sca_tmp_token), medias, media: medias[0] },
    };
  }
  throw loginError(body?.error_description ?? body?.error_code ?? body?.error, res.status, !!sca);
}

/** Étape 1 : identifiant + mot de passe. Renvoie la session, ou la demande de code SMS. */
export async function ftStartLogin(accessCode: string, password: string): Promise<FtLoginResult> {
  const env = await ftLoadEnv();
  const session = new FtSession(env, ftCodeVerifier());
  const sessionId = await authorize(session);
  const id = accessCode.trim();
  const r = await postCredentials(session, sessionId, id, password);
  if ('code' in r) {
    await exchangeCode(session, r.code);
    return { status: 'ok', session };
  }
  logDebug(TAG, `authentification forte demandée (${r.sca.medias.length} média(s))`);
  return { status: 'sca', handle: { ...r.sca, session, sessionId, accessCode: id } };
}

/** Envoie (ou renvoie) le code SMS au média choisi. */
export async function ftSendSms(handle: FtScaHandle): Promise<void> {
  const res = await handle.session.fetch('/security/operation/otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${handle.scaToken}` },
    body: JSON.stringify({
      operationId: handle.operationId,
      valueMedia: handle.media.value,
      typeMedia: handle.media.type,
      template: OTP_TEMPLATE,
    }),
  });
  if (!res.ok) throw new Error(i18next.t('errors.ft_envoi_sms', { status: res.status }));
}

/** Étape 2 : valide le code SMS. Un code refusé lève `errors.ft_code_refuse` (nouvel essai possible). */
export async function ftSubmitSms(handle: FtScaHandle, smsCode: string): Promise<FtSession> {
  const r = await postCredentials(handle.session, handle.sessionId, handle.accessCode, smsCode.trim(), {
    operationId: handle.operationId,
    media: handle.media,
  });
  if (!('code' in r)) throw new Error(i18next.t('errors.ft_code_refuse'));
  await exchangeCode(handle.session, r.code);
  return handle.session;
}

// ─── Lecture des réponses (pures, testées) ───────────────────────────────────

/** Nombre JSON ou chaîne française (« 1 234,56 », « 12,5 % », « - »). */
export function num(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\s  €%]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return undefined;
  return Number(s);
}

/** Groupes de la requête `Equipment` lus par le connecteur. */
export type FtGroup = 'current' | 'savings' | 'lifeInsurance' | 'retirement' | 'pea' | 'securities' | 'cash';

export interface FtAccount {
  id: string;
  label: string;
  accountNumber: string;
  group: FtGroup;
  /** `type.value` Fortuneo (`share-savings-plan`, `life-insurance`…). */
  typeValue?: string;
  balance?: number;
  currency?: string;
}

/** Champs lus sur chaque compte (ceux du client web, sans ses `@defer`). */
const ACCOUNT_FIELDS = 'id label accountNumber type { label value } balance { amount currency }';

/**
 * Requête `Equipment`, champs écrits en ligne pour chaque groupe — exactement la forme validée
 * sur un vrai compte par `tools/fortuneo-probe.mjs`. Pas de fragment : le schéma ne connaît pas
 * de type `Account` et un fragment au type deviné fait rejeter toute la requête (HTTP 400).
 */
export const EQUIPMENT_QUERY = `query Equipment {
  equipment {
    financialPortfolio {
      lifeInsurance { accounts { ${ACCOUNT_FIELDS} } }
      retirementSavingsPlan { accounts { ${ACCOUNT_FIELDS} } }
      shareSavingsPlan { accounts { ${ACCOUNT_FIELDS} } }
      ordinarySecurities { accounts { ${ACCOUNT_FIELDS} } }
      cash { accounts { ${ACCOUNT_FIELDS} } }
    }
    banking {
      current { accounts { ${ACCOUNT_FIELDS} } }
      savings { accounts { ${ACCOUNT_FIELDS} } }
    }
  }
}`;

const GROUP_PATHS: [FtGroup, string, string][] = [
  ['lifeInsurance', 'financialPortfolio', 'lifeInsurance'],
  ['retirement', 'financialPortfolio', 'retirementSavingsPlan'],
  ['pea', 'financialPortfolio', 'shareSavingsPlan'],
  ['securities', 'financialPortfolio', 'ordinarySecurities'],
  ['cash', 'financialPortfolio', 'cash'],
  ['current', 'banking', 'current'],
  ['savings', 'banking', 'savings'],
];

/** Réponse GraphQL `Equipment` → comptes (les prêts et comptes externes sont ignorés). */
export function parseEquipment(json: any): FtAccount[] {
  const eq = json?.data?.equipment;
  if (!eq) throw new Error(i18next.t('errors.ft_format_inattendu'));
  const out: FtAccount[] = [];
  for (const [group, section, key] of GROUP_PATHS) {
    const accounts = eq?.[section]?.[key]?.accounts;
    if (!Array.isArray(accounts)) continue;
    for (const a of accounts) {
      const id = a?.id != null ? String(a.id) : '';
      if (!id) {
        logDebugError(TAG, `compte sans id ignoré (${group})`);
        continue;
      }
      out.push({
        id,
        label: String(a.label ?? a.type?.label ?? ''),
        accountNumber: String(a.accountNumber ?? id),
        group,
        typeValue: a.type?.value ?? undefined,
        balance: num(a.balance?.amount),
        currency: a.balance?.currency ?? undefined,
      });
    }
  }
  return out;
}

/** Type d'enveloppe : d'après `type.value` quand il est connu, sinon d'après le groupe. */
export function ftAccountType(a: FtAccount): AccountType {
  switch (a.typeValue) {
    case 'current-account':
    case 'deposit':
      return 'courant';
    case 'a-savings-account':
    case 'plus-savings-account':
    case 'eco-savings-account':
    case 'youth-savings-account':
    case 'savings':
    case 'cat':
      return 'livret';
    case 'life-insurance':
    case 'capitalisation':
      return 'assurance_vie';
    case 'retirement-savings-plan':
    case 'perp':
    case 'madelin':
    case 'article83':
    case 'article-83':
      return 'per';
    case 'share-savings-plan':
    case 'sme-share-savings-plan':
      return 'pea';
    case 'ordinary-securities-account':
      return 'cto';
  }
  const byGroup: Record<FtGroup, AccountType> = {
    current: 'courant',
    savings: 'livret',
    lifeInsurance: 'assurance_vie',
    retirement: 'per',
    pea: 'pea',
    securities: 'cto',
    // Compte espèces sans titres rattachés : c'est la partie espèces d'un compte-titres.
    cash: 'cto',
  };
  return byGroup[a.group];
}

export interface FtLifeInsurance {
  /** Valorisation du contrat (`estimatedBalance`). */
  totalEur?: number;
  /** Fonds euros (sans ISIN coté : compté en liquidités). */
  euroFundsEur: number;
  holdings: ExternalHolding[];
  /** Cumul des versements (`paymentsCumulativeAmount`), si fourni. */
  paymentsEur?: number;
}

/** `life-insurance/v1/accounts/{id}` → supports. */
export function parseLifeInsurance(json: any): FtLifeInsurance {
  const list = json?.contractsFinancialInstrumentsList;
  if (!json || !Array.isArray(list)) throw new Error(i18next.t('errors.ft_format_inattendu'));
  const holdings: ExternalHolding[] = [];
  let euroFundsEur = 0;
  for (const line of list) {
    const fi = line?.financialInstrument ?? {};
    const balance = num(line?.estimatedBalance) ?? 0;
    if (fi.isEuroFund === true) {
      euroFundsEur += balance;
      continue;
    }
    const name = String(fi.financialInstrumentDescription ?? fi.isinCode ?? '').trim();
    const isin = typeof fi.isinCode === 'string' && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(fi.isinCode.trim())
      ? fi.isinCode.trim()
      : undefined;
    const units = num(line?.unitsNumber);
    const nav = num(fi.netAssetValue);
    if (!name && !isin) {
      logDebugError(TAG, 'support d\'assurance-vie sans nom ni ISIN ignoré', JSON.stringify(line));
      continue;
    }
    // Support non encore valorisé (versement en cours) : une « part » valant le solde estimé.
    const valued = line?.valued !== false && units !== undefined && units > 0;
    const quantity = valued ? units! : 1;
    const unitPriceEur = valued ? nav ?? balance / units! : balance;
    if (!(unitPriceEur > 0) && !(balance > 0)) continue;
    const pru = num(line?.unitCostPrice);
    holdings.push({
      name: name || isin!,
      isin,
      quantity,
      unitPriceEur,
      buyPriceEur: valued && pru !== undefined && pru > 0 ? pru : undefined,
      sourceKey: `fortuneo-uc:${isin ?? fi.referencedCode ?? name}`,
    });
  }
  return {
    totalEur: num(json.estimatedBalance),
    euroFundsEur,
    holdings,
    paymentsEur: num(json.paymentsCumulativeAmount),
  };
}

const POSITION_ARRAY_KEYS = ['holdings', 'positions', 'lines', 'items', 'securities', 'portfolio'];

/** Premier tableau de positions trouvé à la racine (ou sous `data`). */
function positionArray(json: any): any[] | undefined {
  if (Array.isArray(json)) return json;
  for (const root of [json, json?.data]) {
    if (!root || typeof root !== 'object') continue;
    for (const k of POSITION_ARRAY_KEYS) if (Array.isArray(root[k])) return root[k];
  }
  return undefined;
}

function pick(obj: any, ...paths: string[]): unknown {
  for (const p of paths) {
    const v = p.split('.').reduce<any>((o, k) => (o == null ? undefined : o[k]), obj);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

export interface FtMarketPortfolio {
  holdings: ExternalHolding[];
  /** Lignes ignorées (forme inattendue), journalisées. */
  skipped: number;
}

/**
 * `market-account/v2/accounts/{id}/portfolio` → lignes. Le comptant et le SRD (`settlement`
 * `CASH` / `DSO`) d'un même titre sont regroupés (quantités additionnées, PRU pondéré). Les
 * titres cotés avec un ISIN passent en cours Yahoo (`priceSource: 'yahoo'`) : la synchro
 * Fortuneo exige un SMS, les cours se mettent ainsi à jour entre deux connexions.
 */
export function parseMarketPortfolio(json: any): FtMarketPortfolio {
  const list = positionArray(json);
  if (!list) throw new Error(i18next.t('errors.ft_format_inattendu'));
  const merged = new Map<string, { h: ExternalHolding; cost: number; costQty: number }>();
  let skipped = 0;
  for (const p of list) {
    const isinRaw = pick(p, 'isin', 'isinCode', 'instrument.isin', 'instrument.isinCode', 'security.isin');
    const isin = typeof isinRaw === 'string' && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isinRaw.trim()) ? isinRaw.trim() : undefined;
    const name = String(pick(p, 'name', 'label', 'instrument.name', 'instrument.label', 'security.name') ?? isin ?? '').trim();
    const quantity = num(pick(p, 'quantity', 'totalQuantity', 'bearer.quantity', 'nbTitres'));
    const pru = num(pick(p, 'unitCostPrice', 'costPrice', 'averagePurchasePrice', 'pru'));
    const value = num(pick(p, 'valuation', 'marketValue', 'amount', 'value', 'valuation.amount', 'marketValue.amount'));
    const price =
      num(pick(p, 'lastPrice', 'price', 'quote', 'instrument.lastPrice', 'lastPrice.value', 'price.value')) ??
      (value !== undefined && quantity ? value / quantity : undefined);
    if (!name || quantity === undefined || quantity === 0) {
      skipped++;
      logDebugError(TAG, 'position PEA/CTO non reconnue, ignorée', JSON.stringify(p));
      continue;
    }
    const key = isin ?? `n:${name.toLowerCase()}`;
    const known = merged.get(key);
    if (known) {
      known.h.quantity += quantity;
      if (pru !== undefined) {
        known.cost += pru * quantity;
        known.costQty += quantity;
      }
      if (price !== undefined && known.h.priceIsEstimate) {
        known.h.unitPriceEur = price;
        known.h.priceIsEstimate = undefined;
      }
      continue;
    }
    merged.set(key, {
      h: {
        name,
        isin,
        quantity,
        // Pas de cours dans la réponse : le PRU sert de repli jusqu'au prochain cours Yahoo.
        unitPriceEur: price ?? pru ?? 0,
        priceIsEstimate: price === undefined ? true : undefined,
        priceSource: isin ? 'yahoo' : 'exchange',
      },
      cost: pru !== undefined ? pru * quantity : 0,
      costQty: pru !== undefined ? quantity : 0,
    });
  }
  const holdings = [...merged.values()].map(({ h, cost, costQty }) => ({
    ...h,
    buyPriceEur: costQty > 0 ? cost / costQty : undefined,
  }));
  return { holdings, skipped };
}

// ─── Récupération ────────────────────────────────────────────────────────────

async function getJson(session: FtSession, path: string): Promise<any> {
  const res = await session.fetch(path);
  if (res.status === 401 || res.status === 403) throw new Error(i18next.t('errors.ft_session_expiree'));
  if (!res.ok) throw new Error(i18next.t('errors.ft_http', { status: res.status }));
  return res.json();
}

/** Messages d'erreur GraphQL d'une réponse (`errors[].message`), vides s'il n'y en a pas. */
export function graphqlErrors(json: any): string[] {
  if (!Array.isArray(json?.errors)) return [];
  return json.errors.map((e: any) => String(e?.message ?? JSON.stringify(e)));
}

/**
 * Appel GraphQL `account-items-bff`. Le serveur répond **HTTP 400** à une requête qu'il refuse
 * (validation du schéma) avec les raisons dans `errors` : elles sont journalisées et remontées
 * telles quelles, sinon l'erreur se résume à « HTTP 400 » et la cause reste invisible.
 */
async function graphql(session: FtSession, query: string, variables?: Record<string, unknown>): Promise<any> {
  const name = /(?:query|mutation)\s+(\w+)/.exec(query)?.[1];
  const res = await session.fetch('/account-items-bff/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operationName: name, query, variables: variables ?? {} }),
  });
  if (res.status === 401 || res.status === 403) throw new Error(i18next.t('errors.ft_session_expiree'));
  const json = await res.json().catch(() => null);
  const errors = graphqlErrors(json);
  if (errors.length > 0) logDebugError(TAG, `GraphQL ${name ?? '?'} : ${errors.length} erreur(s)`, errors.join('\n').slice(0, 2000));
  if (!res.ok || json?.data == null) {
    if (errors.length > 0) {
      throw new Error(i18next.t('errors.ft_requete_refusee', { operation: name ?? '?', message: errors[0].slice(0, 200) }));
    }
    if (!res.ok) throw new Error(i18next.t('errors.ft_http', { status: res.status }));
  }
  return json;
}

const ASSOCIATED_CASH_QUERY = `query getAssociatedCashAccount($accountId: String!) {
  accountAdditionalInfos(accountId: $accountId) { associatedCashAccount }
}`;

export interface FtSnapshot {
  accounts: FtAccount[];
  life: Record<string, FtLifeInsurance>;
  market: Record<string, FtMarketPortfolio>;
  /** Compte-titres / PEA → compte espèces rattaché (id ou numéro). */
  cashOf: Record<string, string>;
  warnings: string[];
}

/** Liste des comptes, puis détail des assurances-vie et des comptes-titres. */
export async function ftFetchPortfolio(session: FtSession): Promise<FtSnapshot> {
  const warnings: string[] = [];
  const accounts = parseEquipment(await graphql(session, EQUIPMENT_QUERY));
  logDebug(TAG, `Equipment : ${accounts.length} compte(s)`, accounts.map((a) => `${a.group}/${a.typeValue ?? '?'}`).join(', '));

  const life: Record<string, FtLifeInsurance> = {};
  const market: Record<string, FtMarketPortfolio> = {};
  const cashOf: Record<string, string> = {};
  for (const a of accounts) {
    const label = a.label || a.accountNumber;
    try {
      if (a.group === 'lifeInsurance' || a.group === 'retirement') {
        life[a.id] = parseLifeInsurance(await getJson(session, `/life-insurance/v1/accounts/${encodeURIComponent(a.id)}`));
      } else if (a.group === 'pea' || a.group === 'securities') {
        const parsed = parseMarketPortfolio(
          await getJson(session, `/market-account/v2/accounts/${encodeURIComponent(a.id)}/portfolio`)
        );
        market[a.id] = parsed;
        if (parsed.skipped > 0) warnings.push(i18next.t('errors.ft_positions_ignorees', { count: parsed.skipped, account: label }));
        try {
          const r = await graphql(session, ASSOCIATED_CASH_QUERY, { accountId: a.id });
          const cash = r?.data?.accountAdditionalInfos?.associatedCashAccount;
          if (cash) cashOf[a.id] = String(cash);
        } catch (e: any) {
          logDebugError(TAG, `compte espèces de ${a.group} introuvable`, String(e?.message ?? e));
        }
      }
    } catch (e: any) {
      // Détail indisponible : le compte n'est PAS émis (ses lignes actuelles restent intactes).
      warnings.push(i18next.t('errors.ft_detail_indisponible', { account: label, message: e?.message ?? e }));
    }
  }
  return { accounts, life, market, cashOf, warnings };
}

// ─── Comptes de l'application ────────────────────────────────────────────────

/** `externalId` stable d'un compte Fortuneo. */
export function ftExternalId(a: FtAccount): string {
  return `fortuneo-${a.accountNumber || a.id}`;
}

/**
 * Comptes à persister. Un compte espèces rattaché à un PEA / compte-titres est fondu dans ce
 * dernier (liquidités de l'enveloppe) ; un compte dont le détail n'a pas pu être lu n'est pas
 * émis, pour ne pas effacer ses lignes.
 */
export function ftBuildAccounts(snap: FtSnapshot): ExternalAccount[] {
  const institution = 'Fortuneo';
  const byRef = new Map<string, FtAccount>();
  for (const a of snap.accounts) {
    if (a.group !== 'cash') continue;
    byRef.set(a.id, a);
    byRef.set(a.accountNumber, a);
  }
  const absorbed = new Set<string>();
  const out: ExternalAccount[] = [];

  for (const a of snap.accounts) {
    const base = { externalId: ftExternalId(a), name: a.label || a.accountNumber, type: ftAccountType(a), institution };
    if (a.group === 'lifeInsurance' || a.group === 'retirement') {
      const li = snap.life[a.id];
      if (!li) continue;
      const lines = li.holdings.reduce((s, h) => s + h.quantity * h.unitPriceEur, 0);
      // Écart (opérations en cours de valorisation) : compté en liquidités pour retomber sur le total.
      const gap = li.totalEur !== undefined ? li.totalEur - li.euroFundsEur - lines : 0;
      out.push({ ...base, holdings: li.holdings, cashBalanceEur: li.euroFundsEur + (gap > 0.01 ? gap : 0) });
    } else if (a.group === 'pea' || a.group === 'securities') {
      const mp = snap.market[a.id];
      if (!mp) continue;
      const cashRef = snap.cashOf[a.id];
      const cash = cashRef ? byRef.get(cashRef) : undefined;
      if (cash) absorbed.add(cash.id);
      out.push({ ...base, holdings: mp.holdings, cashBalanceEur: cash?.balance ?? 0 });
    }
  }
  for (const a of snap.accounts) {
    if (a.group === 'pea' || a.group === 'securities' || a.group === 'lifeInsurance' || a.group === 'retirement') continue;
    if (absorbed.has(a.id)) continue;
    if (a.balance === undefined) continue;
    out.push({
      externalId: ftExternalId(a),
      name: a.label || a.accountNumber,
      type: ftAccountType(a),
      institution,
      holdings: [],
      cashBalanceEur: a.balance,
    });
  }
  return out;
}
