/**
 * Connecteur BoursoBank — API NON OFFICIELLE : on rejoue le site client
 * (clients.boursobank.com) comme le fait le projet MIT azerpas/bourso-api, dont seul le
 * *protocole* est repris. Aucune API publique n'existe pour les particuliers.
 *
 * Flux (vérifié sur un vrai compte en 2026-12, voir AGENTS.md) :
 *  1. `GET /connexion/` renvoie une page qui pose `__brs_mit` en JavaScript puis se recharge.
 *     Ce cookie est exigé à CHAQUE requête suivante : il est posé dans le magasin natif
 *     (`setNativeCookie`), car OkHttp écrase un en-tête `Cookie` manuel sur Android.
 *  2. Second `GET /connexion/` → `form[_token]` (et cookie de session `brsxd_secure`).
 *  3. `GET /connexion/clavier-virtuel` → clavier virtuel : 10 boutons `data-matrix-key="ABC"`
 *     dont le chiffre est une image SVG (reconnue par son empreinte), et un défi aléatoire.
 *  4. `POST /connexion/saisie-mot-de-passe` : le mot de passe est la suite des clés du clavier.
 *  5. `GET /` : connecté si la page contient le lien de déconnexion ; un renvoi vers
 *     `/securisation` demande une validation dans l'app BoursoBank (« web to app »).
 *  6. Données : liste des comptes (HTML), puis pour chaque compte-titres / PEA le résumé JSON
 *     de l'API trading (positions avec ISIN, PRU, cours, espèces, versements cumulés).
 *
 * Natif uniquement (CORS dans le navigateur). Les redirections sont suivies par le système :
 * on juge du résultat sur la page d'arrivée, jamais sur un code 302.
 */
import { logDebug, logDebugError, tracedFetch } from '../debugLog';
import i18next from '../i18n';
import { setNativeCookie } from '../nativeCookies';
import type { AccountType } from '../types';
import type { ExternalAccount, ExternalHolding } from './types';

const TAG = 'boursobank';
export const BB_BASE = 'https://clients.boursobank.com';
export const BB_INSTITUTION = 'BoursoBank';
/** Domaine que la page de connexion donne à `__brs_mit` (`"." + location.hostname`). */
const COOKIE_DOMAIN = '.clients.boursobank.com';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';
const HTML_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fr-FR,fr;q=0.9',
};

// ─── Analyse des pages (fonctions pures, testées) ───────────────────────────

/** Valeur de `__brs_mit` posée en JavaScript par la première page de connexion. */
export function extractBrsMitCookie(html: string): string | null {
  return html.match(/__brs_mit=([^;"'\s]+)/)?.[1] ?? null;
}

/** Jeton CSRF `form[_token]` d'un formulaire (connexion, sécurisation). */
export function extractFormToken(html: string): string | null {
  return html.match(/name="form\[_token\]"[^>]*?value="([^"]+)"/)?.[1]?.trim() ?? null;
}

/** Défi aléatoire associé à la disposition du clavier virtuel. */
export function extractChallenge(html: string): string | null {
  return html.match(/data-matrix-random-challenge\]"\)\.val\("([^"]+)"\)/)?.[1] ?? null;
}

/** Empreinte FNV-1a 32 bits (hexadécimal) : identifie une image du clavier sans stocker 10 SVG. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Empreinte du contenu base64 de chaque chiffre du clavier → chiffre. Les images sont fixes
 * (seul leur ordre change à chaque affichage) : une image inconnue veut dire que BoursoBank a
 * changé son clavier, on échoue alors bruyamment plutôt que de taper un mauvais mot de passe.
 */
export const KEYPAD_DIGITS: Record<string, number> = {
  fc21fc9b: 0,
  d9eda5b3: 1,
  c4a3d876: 2,
  b06b49a5: 3,
  '7b978172': 4,
  '200c1a80': 5,
  c508a10f: 6,
  '36eeac99': 7,
  e2037d1b: 8,
  '39f69760': 9,
};

/** Clavier virtuel : `keys[d]` est la clé à envoyer pour le chiffre `d`. */
export function extractKeypad(html: string): string[] {
  const keys: (string | undefined)[] = new Array(10).fill(undefined);
  const re = /data-matrix-key="([A-Z]+)"[\s\S]*?src="data:image\/svg\+xml;base64,\s*([A-Za-z0-9+/=]+)"/g;
  let found = 0;
  for (const m of html.matchAll(re)) {
    found++;
    const digit = KEYPAD_DIGITS[fnv1a(m[2])];
    if (digit === undefined || keys[digit] !== undefined) {
      logDebugError(TAG, `Clavier virtuel : image inconnue (empreinte ${fnv1a(m[2])})`);
      throw new Error(i18next.t('errors.bb_clavier_inconnu'));
    }
    keys[digit] = m[1];
  }
  if (found !== 10 || keys.some((k) => k === undefined)) {
    logDebugError(TAG, `Clavier virtuel : ${found} touche(s) reconnue(s) au lieu de 10`);
    throw new Error(i18next.t('errors.bb_clavier_inconnu'));
  }
  return keys as string[];
}

/** Mot de passe (chiffres) → suite des clés du clavier virtuel, séparées par `|`. */
export function passwordToKeys(keys: string[], password: string): string {
  if (!/^\d+$/.test(password)) throw new Error(i18next.t('errors.bb_mot_de_passe_invalide'));
  return [...password].map((d) => keys[Number(d)]).join('|');
}

export interface BrsConfig {
  apiUrl: string;
  userHash: string | null;
}

/** `window.BRS_CONFIG` de la page : URL de l'API et identifiant (haché) de l'utilisateur. */
export function extractBrsConfig(html: string): BrsConfig | null {
  const unescape = (s: string) => s.replace(/\\\//g, '/');
  const apiUrl = html.match(/"API_URL"\s*:\s*"([^"]+)"/)?.[1];
  if (!apiUrl) return null;
  const userHash = html.match(/"USER_HASH"\s*:\s*"([^"]+)"/)?.[1] ?? null;
  return { apiUrl: unescape(apiUrl).replace(/\/+$/, ''), userHash };
}

/** Page d'un client connecté (lien de déconnexion présent). */
export function isLoggedIn(html: string): boolean {
  return html.includes('href="/se-deconnecter"');
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Paramètres du défi « web to app » de la page `/securisation/validation`. */
export function extractOtpParams(html: string): { otpId: string; formState: string } | null {
  const raw = html.match(/data-strong-authentication-payload="(\{[\s\S]*?\})">/)?.[1];
  if (!raw) return null;
  try {
    const payload = JSON.parse(decodeEntities(raw));
    const params = payload?.challenges?.[0]?.parameters?.formScreen?.actions?.check?.api?.params;
    if (typeof params?.resourceId !== 'string' || typeof params?.formState !== 'string') return null;
    return { otpId: params.resourceId, formState: params.formState };
  } catch {
    return null;
  }
}

/** Type de validation proposé par la page de sécurisation (seul « web to app » est géré). */
export function extractMfaType(html: string): 'webtoapp' | 'sms' | 'email' | null {
  if (html.includes('brs-otp-webtoapp')) return 'webtoapp';
  return (html.match(/brs-otp-(sms|email)/)?.[1] as 'sms' | 'email' | undefined) ?? null;
}

/** Montant affiché à la française (« 1 234,56 € », « −9 495,82 € ») → nombre. */
export function parseFrAmount(text: string): number | null {
  const cleaned = decodeEntities(text)
    .replace(/[\s  €]/g, '')
    .replace(/[−–]/g, '-')
    .replace(/\./g, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type BbSection = 'bank' | 'savings' | 'trading' | 'loan' | 'other';

export interface BbAccount {
  /** Identifiant hexadécimal (32 caractères) du compte chez BoursoBank. */
  id: string;
  /** Segment d'URL du type de compte : `cav`, `ord`, `pea`, `epargne/ldd`… */
  kind: string;
  /** Rubrique du tableau de bord où le compte est listé (`data-summary-*`). */
  section: BbSection;
  name: string;
  balance: number | null;
}

function sectionOf(name: string): BbSection {
  return (['bank', 'savings', 'trading', 'loan'] as const).find((s) => s === name) ?? 'other';
}

function spanText(inner: string, cls: string): string | null {
  const m = inner.match(new RegExp(`class="${cls}[^"]*"[^>]*>([^<]*)<`));
  return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : null;
}

/**
 * Comptes BoursoBank du tableau de bord (`/dashboard/liste-comptes`). Les tuiles
 * promotionnelles (découvert, prêt…) n'ont pas de lien `/compte/…` et sont ignorées, de même
 * que les comptes d'autres banques agrégés par BoursoBank (sous-libellé ≠ BoursoBank).
 */
export function parseAccountList(html: string): BbAccount[] {
  const markers = [...html.matchAll(/<ul[^>]*data-summary-([a-z]+)/g)].map((m) => ({
    at: m.index ?? 0,
    section: sectionOf(m[1]),
  }));
  const accounts: BbAccount[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href="\/compte\/([a-z0-9/-]*?)\/?([a-f0-9]{32})\/"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of html.matchAll(re)) {
    const [, kind, id, inner] = m;
    if (seen.has(id)) continue;
    const bank = spanText(inner, 'c-info-box__account-sub-label');
    if (bank && !/bourso/i.test(bank)) continue;
    seen.add(id);
    const at = m.index ?? 0;
    const section = markers.filter((mk) => mk.at < at).pop()?.section ?? 'other';
    const balanceText = spanText(inner, 'c-info-box__account-balance');
    accounts.push({
      id,
      kind: kind.replace(/\/+$/, ''),
      section,
      name: spanText(inner, 'c-info-box__account-label') ?? kind,
      balance: balanceText ? parseFrAmount(balanceText) : null,
    });
  }
  return accounts;
}

/** Type de compte de l'app pour un compte BoursoBank ; `null` = non importé (crédits). */
export function bbAccountType(a: Pick<BbAccount, 'kind' | 'section'>): AccountType | null {
  const kind = a.kind.toLowerCase();
  if (a.section === 'loan' || /^(credit|pret|immo)/.test(kind)) return null;
  if (kind.startsWith('pea')) return 'pea';
  if (kind === 'ord' || kind.startsWith('ord')) return 'cto';
  if (kind === 'cav' || kind.startsWith('cav')) return 'courant';
  if (kind.startsWith('epargne')) return 'livret';
  if (/^(av|assurance|vie)/.test(kind)) return 'assurance_vie';
  if (kind.startsWith('per')) return 'per';
  if (a.section === 'savings') return 'livret';
  if (a.section === 'trading') return 'cto';
  if (a.section === 'bank') return 'courant';
  return null;
}

/** Comptes dont les positions s'obtiennent par le résumé de l'API trading. */
export function isTradingAccount(a: Pick<BbAccount, 'kind' | 'section'>): boolean {
  const type = bbAccountType(a);
  return type === 'pea' || type === 'cto';
}

export interface BbTradingSummary {
  cashEur: number | null;
  /** Versements cumulés (`contribution`), utilisés pour le plafond PEA. */
  contributionEur: number | null;
  /** Date d'ouverture (YYYY-MM-DD). */
  activationDate: string | null;
  positions: ExternalHolding[];
  warnings: string[];
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

/** `{ value, currency }` (format de l'API) ou nombre brut → nombre. */
function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v && typeof v === 'object' && typeof (v as { value?: unknown }).value === 'number') {
    const n = (v as { value: number }).value;
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function cur(v: unknown, fallback: string): string {
  const c = v && typeof v === 'object' ? (v as { currency?: unknown }).currency : undefined;
  return typeof c === 'string' && c ? c.toUpperCase() : fallback;
}

/**
 * Résumé d'un compte-titres / PEA (`trading/accounts/summary/<id>`) : un tableau d'éléments
 * `{ id: 'account' | 'positions' | 'liquidations', … }`. Les positions portent leur ISIN, leur
 * PRU (`buyingPrice`), leur cours (`last`) et leur valorisation (`amount`). Plusieurs noms de
 * champs sont acceptés ; une ligne illisible est signalée et journalisée, jamais valorisée à 0.
 */
export function parseTradingSummary(body: unknown): BbTradingSummary {
  const items: any[] = Array.isArray(body) ? body : Array.isArray((body as any)?.items) ? (body as any).items : [];
  const account = items.find((i) => i?.id === 'account')?.account ?? null;
  const rawPositions: any[] = items.flatMap((i) => (i?.id === 'positions' && Array.isArray(i.positions) ? i.positions : []));
  const warnings: string[] = [];
  const positions: ExternalHolding[] = [];

  for (const p of rawPositions) {
    const name = String(p?.label ?? p?.name ?? p?.symbol ?? '?');
    const quantity = num(p?.quantity);
    if (quantity === undefined || quantity <= 0) {
      logDebugError(TAG, `Position ignorée (quantité illisible) : ${JSON.stringify(p).slice(0, 400)}`);
      warnings.push(i18next.t('errors.bb_position_illisible', { name }));
      continue;
    }
    const currency = cur(p?.last, typeof p?.currency === 'string' ? p.currency.toUpperCase() : 'EUR');
    const last = num(p?.last);
    const amount = num(p?.amount);
    const amountEur = amount !== undefined && cur(p?.amount, 'EUR') === 'EUR' ? amount : undefined;
    let unitPriceEur: number | undefined;
    if (last !== undefined && currency === 'EUR') unitPriceEur = last;
    else if (amountEur !== undefined) unitPriceEur = amountEur / quantity;
    if (unitPriceEur === undefined) {
      logDebugError(TAG, `Position ignorée (cours introuvable ou devise ${currency}) : ${JSON.stringify(p).slice(0, 400)}`);
      warnings.push(i18next.t('errors.bb_cours_introuvable', { name }));
      continue;
    }
    const buying = num(p?.buyingPrice ?? p?.buyPrice ?? p?.pru);
    let buyPriceEur: number | undefined;
    if (buying !== undefined && buying > 0) {
      if (cur(p?.buyingPrice, currency) === 'EUR') buyPriceEur = buying;
      else if (last) buyPriceEur = buying * (unitPriceEur / last);
    }
    const isin = typeof p?.isin === 'string' && ISIN_RE.test(p.isin) ? p.isin : undefined;
    positions.push({
      name,
      symbol: typeof p?.symbol === 'string' ? p.symbol : undefined,
      isin,
      quantity,
      unitPriceEur,
      buyPriceEur,
    });
  }

  const cash = num(account?.cash ?? account?.balance);
  return {
    cashEur: cash !== undefined && cur(account?.cash ?? account?.balance, 'EUR') === 'EUR' ? cash : null,
    contributionEur: num(account?.contribution) ?? null,
    activationDate:
      typeof account?.activationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(account.activationDate)
        ? account.activationDate
        : null,
    positions,
    warnings,
  };
}

/** Comptes BoursoBank → comptes de l'app. `summaries` : résumés des comptes-titres / PEA lus. */
export function bbBuildAccounts(
  accounts: BbAccount[],
  summaries: Record<string, BbTradingSummary>
): ExternalAccount[] {
  const out: ExternalAccount[] = [];
  for (const a of accounts) {
    const type = bbAccountType(a);
    if (!type) continue;
    const base = { externalId: `boursobank-${a.id}`, name: a.name, type, institution: BB_INSTITUTION };
    if (isTradingAccount(a)) {
      const s = summaries[a.id];
      // Sans résumé, on ne sait pas séparer espèces et titres : le compte n'est pas touché.
      if (!s) continue;
      out.push({
        ...base,
        cashBalanceEur: s.cashEur ?? 0,
        holdings: s.positions,
        ...(type === 'pea' && s.contributionEur !== null ? { peaDepositsEur: s.contributionEur } : {}),
        ...(s.activationDate ? { openingDate: s.activationDate } : {}),
      });
    } else {
      if (a.balance === null) continue;
      out.push({ ...base, cashBalanceEur: a.balance, holdings: [] });
    }
  }
  return out;
}

// ─── Réseau ─────────────────────────────────────────────────────────────────

async function getHtml(path: string): Promise<string> {
  const res = await tracedFetch(TAG, `${BB_BASE}${path}`, { headers: HTML_HEADERS });
  if (!res.ok) throw new Error(i18next.t('errors.bb_http', { status: res.status }));
  return res.text();
}

async function setBrsCookies(mit: string): Promise<void> {
  await setNativeCookie(`${BB_BASE}/`, `__brs_mit=${mit}; domain=${COOKIE_DOMAIN}; path=/`);
  await setNativeCookie(`${BB_BASE}/`, `brsDomainMigration=migrated; domain=${COOKIE_DOMAIN}; path=/`);
}

/** Défi de validation dans l'app BoursoBank, à passer à `bbAwaitMfa`. */
export interface BbMfaHandle {
  apiUrl: string;
  userHash: string;
  otpId: string;
  formState: string;
  formToken: string;
}

export type BbLoginResult = { status: 'ok' } | { status: 'mfa'; handle: BbMfaHandle };

/** Démarre (ou relance) la notification de validation dans l'app BoursoBank. */
export async function bbStartMfa(handle: BbMfaHandle): Promise<void> {
  const url = `${handle.apiUrl}/fr-FR/_user_/_${handle.userHash}_/session/challenge/startwebtoapp/${handle.otpId}`;
  const res = await tracedFetch(TAG, url, {
    method: 'POST',
    headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ formState: handle.formState }),
  });
  const json = res.ok ? await res.json().catch(() => null) : null;
  if (json?.success !== true) {
    logDebugError(TAG, `Démarrage de la validation refusé : HTTP ${res.status} ${JSON.stringify(json)?.slice(0, 300)}`);
    throw new Error(i18next.t('errors.bb_validation_impossible', { status: res.status }));
  }
}

/** Prépare la validation « web to app » après un mot de passe accepté (renvoi vers /securisation). */
async function prepareMfa(): Promise<BbMfaHandle> {
  await getHtml('/securisation');
  const page = await getHtml('/securisation/validation');
  const type = extractMfaType(page);
  if (type !== 'webtoapp') {
    logDebugError(TAG, `Page de sécurisation : validation ${type ?? 'inconnue'}`);
    throw new Error(
      type ? i18next.t('errors.bb_validation_non_geree', { type }) : i18next.t('errors.bb_page_inattendue')
    );
  }
  const config = extractBrsConfig(page);
  const otp = extractOtpParams(page);
  const formToken = extractFormToken(page);
  if (!config?.userHash || !otp || !formToken) {
    logDebugError(TAG, `Page de sécurisation illisible (config=${!!config?.userHash}, otp=${!!otp}, jeton=${!!formToken})`);
    throw new Error(i18next.t('errors.bb_page_inattendue'));
  }
  const handle = { apiUrl: config.apiUrl, userHash: config.userHash, ...otp, formToken };
  await bbStartMfa(handle);
  return handle;
}

/**
 * Connexion : numéro client + mot de passe (chiffres). Renvoie `ok` si la session est ouverte
 * (ou l'était déjà), `mfa` si BoursoBank demande une validation dans son app — la notification
 * est alors déjà envoyée, il reste à appeler `bbAwaitMfa`.
 */
export async function bbLogin(clientNumber: string, password: string): Promise<BbLoginResult> {
  const id = clientNumber.trim();
  if (!/^\d+$/.test(password)) throw new Error(i18next.t('errors.bb_mot_de_passe_invalide'));

  const first = await getHtml('/connexion/');
  const mit = extractBrsMitCookie(first);
  if (mit) await setBrsCookies(mit);
  const page = mit ? await getHtml('/connexion/') : first;
  if (isLoggedIn(page)) {
    logDebug(TAG, 'Session BoursoBank encore ouverte : connexion réutilisée');
    return { status: 'ok' };
  }
  const token = extractFormToken(page);
  if (!token) {
    logDebugError(TAG, `Page de connexion sans jeton (cookie __brs_mit ${mit ? 'posé' : 'absent'})`);
    throw new Error(i18next.t('errors.bb_page_inattendue'));
  }

  const pad = await getHtml('/connexion/clavier-virtuel?_hinclude=1');
  const keys = extractKeypad(pad);
  const challenge = extractChallenge(pad);
  if (!challenge) {
    logDebugError(TAG, 'Clavier virtuel sans défi aléatoire');
    throw new Error(i18next.t('errors.bb_clavier_inconnu'));
  }

  const form = new FormData();
  form.append('form[fakePassword]', '••••••••');
  form.append('form[ajx]', '1');
  form.append('form[password]', passwordToKeys(keys, password));
  form.append('form[passwordAck]', '{"ry":[],"pt":[],"js":true}');
  form.append('form[platformAuthenticatorAvailable]', '1');
  form.append('form[matrixRandomChallenge]', challenge);
  form.append('form[_token]', token);
  form.append('form[clientNumber]', id);
  const res = await tracedFetch(TAG, `${BB_BASE}/connexion/saisie-mot-de-passe`, {
    method: 'POST',
    headers: HTML_HEADERS,
    body: form,
  });
  const answer = await res.text().catch(() => '');
  if (/Identifiant ou mot de passe invalide|Erreur d'authentification/.test(answer)) {
    throw new Error(i18next.t('errors.bb_identifiants_invalides'));
  }
  if (res.status >= 400) throw new Error(i18next.t('errors.bb_http', { status: res.status }));

  const home = await getHtml('/');
  if (isLoggedIn(home)) return { status: 'ok' };
  if (home.includes('/securisation')) return { status: 'mfa', handle: await prepareMfa() };
  logDebugError(TAG, "Pas de session après le mot de passe (ni tableau de bord, ni /securisation)");
  throw new Error(i18next.t('errors.bb_identifiants_invalides'));
}

/**
 * Attend la validation dans l'app BoursoBank (interrogation toutes les `intervalMs`), puis
 * valide le formulaire de sécurisation pour ouvrir la session.
 */
export async function bbAwaitMfa(
  handle: BbMfaHandle,
  opts: { intervalMs?: number; timeoutMs?: number; shouldAbort?: () => boolean } = {}
): Promise<void> {
  const intervalMs = opts.intervalMs ?? 3000;
  const deadline = Date.now() + (opts.timeoutMs ?? 180_000);
  const url = `${handle.apiUrl}/_user_/_${handle.userHash}_/session/challenge/checkwebtoapp/${handle.otpId}`;
  while (Date.now() < deadline) {
    if (opts.shouldAbort?.()) throw new Error(i18next.t('errors.connexion_annulee'));
    const res = await tracedFetch(TAG, url, {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ formState: handle.formState }),
    });
    if (!res.ok) throw new Error(i18next.t('errors.bb_validation_impossible', { status: res.status }));
    const json = await res.json().catch(() => null);
    if (json?.success === true) {
      await tracedFetch(TAG, `${BB_BASE}/securisation/validation`, {
        method: 'POST',
        headers: {
          ...HTML_HEADERS,
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: BB_BASE,
          Referer: `${BB_BASE}/securisation/validation`,
        },
        body: `${encodeURIComponent('form[_token]')}=${encodeURIComponent(handle.formToken)}`,
      });
      const home = await getHtml('/');
      if (isLoggedIn(home)) return;
      logDebugError(TAG, 'Validation acceptée mais pas de session ouverte');
      throw new Error(i18next.t('errors.bb_page_inattendue'));
    }
    if (typeof json?.qrcode === 'string') throw new Error(i18next.t('errors.bb_qrcode_requis'));
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(i18next.t('errors.bb_delai_depasse'));
}

export interface BbPortfolio {
  accounts: BbAccount[];
  summaries: Record<string, BbTradingSummary>;
  warnings: string[];
}

/**
 * Comptes et positions d'une session ouverte. Un résumé de compte-titres illisible ajoute un
 * avertissement et laisse ce compte de côté (ses données actuelles ne sont pas écrasées).
 */
export async function bbFetchPortfolio(): Promise<BbPortfolio> {
  const home = await getHtml('/');
  if (!isLoggedIn(home)) throw new Error(i18next.t('errors.bb_session_expiree'));
  const config = extractBrsConfig(home);

  const accounts = parseAccountList(
    await getHtml('/dashboard/liste-comptes?rumroute=dashboard.new_accounts&_hinclude=1')
  );
  logDebug(TAG, `${accounts.length} compte(s) : ${accounts.map((a) => `${a.kind}/${a.section}`).join(', ')}`);
  if (accounts.length === 0) throw new Error(i18next.t('errors.bb_aucun_compte'));

  const warnings: string[] = [];
  const summaries: Record<string, BbTradingSummary> = {};
  for (const a of accounts.filter(isTradingAccount)) {
    try {
      if (!config?.userHash) throw new Error(i18next.t('errors.bb_page_inattendue'));
      const url =
        `${config.apiUrl}/_user_/_${config.userHash}_/trading/accounts/summary/${a.id}` +
        '?_host=tradingboard.boursobank.com&position=ACCOUNTING&responseFormat=true';
      const res = await tracedFetch(TAG, url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const summary = parseTradingSummary(await res.json());
      summaries[a.id] = summary;
      warnings.push(...summary.warnings);
    } catch (e: any) {
      logDebugError(TAG, `Résumé du compte ${a.kind} illisible : ${e?.message ?? e}`);
      warnings.push(i18next.t('errors.bb_positions_indisponibles', { name: a.name, message: e?.message ?? e }));
    }
  }
  return { accounts, summaries, warnings };
}
