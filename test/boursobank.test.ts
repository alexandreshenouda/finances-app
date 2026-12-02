import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import {
  BB_BASE,
  bbAccountType,
  bbAwaitMfa,
  bbBuildAccounts,
  bbFetchPortfolio,
  bbLogin,
  bbStartMfa,
  extractBrsConfig,
  extractBrsMitCookie,
  extractChallenge,
  extractFormToken,
  extractKeypad,
  extractMfaType,
  extractOtpParams,
  fnv1a,
  isLoggedIn,
  isTradingAccount,
  parseAccountList,
  parseFrAmount,
  parseTradingSummary,
  passwordToKeys,
  type BbAccount,
  type BbMfaHandle,
} from '../src/lib/connectors/boursobank';
import { nativeCookiesAvailable } from '../src/lib/nativeCookies';
import {
  API_URL,
  BRS_MIT,
  CAV_ID,
  CHALLENGE,
  FORM_TOKEN,
  KEYPAD_LAYOUT,
  KEYPAD_SVGS,
  LDD_ID,
  ORD_ID,
  PEA_ID,
  USER_HASH,
  accountListPage,
  cookiePage,
  dashboardPage,
  keypadPage,
  loginPage,
  position,
  securisationRedirectPage,
  tradingSummary,
  validationPage,
} from './boursoPages';
import { json, mockFetch, text, type FetchCall } from './http';
import { __nativeCookies, __nativeModules } from './stubs/expo';

const HOME = /clients\.boursobank\.com\/$/;
const realCookies = __nativeModules.NativeCookies;

beforeEach(() => {
  __nativeCookies.length = 0;
  __nativeModules.NativeCookies = realCookies;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Clé attendue pour chaque chiffre, lue directement dans la disposition du gabarit. */
const keyOf = (digit: number) => KEYPAD_LAYOUT.find(([, d]) => d === digit)![0];

describe('analyse des pages de connexion', () => {
  it('lit le cookie __brs_mit posé en JavaScript', () => {
    expect(extractBrsMitCookie(cookiePage())).toBe(BRS_MIT);
    expect(extractBrsMitCookie(loginPage())).toBeNull();
  });

  it('lit le jeton du formulaire et le défi du clavier', () => {
    expect(extractFormToken(loginPage())).toBe(FORM_TOKEN);
    expect(extractFormToken(cookiePage())).toBeNull();
    expect(extractChallenge(keypadPage())).toBe(CHALLENGE);
    expect(extractChallenge(keypadPage(KEYPAD_LAYOUT, KEYPAD_SVGS, null))).toBeNull();
  });

  it('calcule une empreinte FNV-1a 32 bits standard', () => {
    // Vecteurs de référence de l'algorithme (chaîne vide = offset basis).
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('a')).toBe('e40c292c');
  });

  it('reconnaît les chiffres du clavier virtuel, quel que soit leur ordre', () => {
    const keys = extractKeypad(keypadPage());
    expect(keys).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(keyOf));
    const reversed = [...KEYPAD_LAYOUT].reverse();
    expect(extractKeypad(keypadPage(reversed))).toEqual(keys);
  });

  it('traduit le mot de passe en clés du clavier', () => {
    const keys = extractKeypad(keypadPage());
    expect(passwordToKeys(keys, '12345678')).toBe([1, 2, 3, 4, 5, 6, 7, 8].map(keyOf).join('|'));
    expect(() => passwordToKeys(keys, '12a4')).toThrow('ne contient que des chiffres');
  });

  it('échoue bruyamment si le clavier change', () => {
    const unknown = { ...KEYPAD_SVGS, 3: 'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=' };
    expect(() => extractKeypad(keypadPage(KEYPAD_LAYOUT, unknown))).toThrow('clavier virtuel de BoursoBank a changé');
    expect(() => extractKeypad(keypadPage(KEYPAD_LAYOUT.slice(1)))).toThrow('clavier virtuel');
    const duplicated: [string, number][] = KEYPAD_LAYOUT.map(([k, d]) => [k, d === 0 ? 1 : d]);
    expect(() => extractKeypad(keypadPage(duplicated))).toThrow('clavier virtuel');
  });

  it('lit BRS_CONFIG et l’état de connexion', () => {
    expect(extractBrsConfig(dashboardPage())).toEqual({ apiUrl: API_URL, userHash: USER_HASH });
    expect(extractBrsConfig(loginPage())).toEqual({ apiUrl: API_URL, userHash: null });
    expect(extractBrsConfig('<html></html>')).toBeNull();
    expect(isLoggedIn(dashboardPage())).toBe(true);
    expect(isLoggedIn(loginPage())).toBe(false);
  });

  it('lit le défi de validation dans l’app', () => {
    expect(extractOtpParams(validationPage())).toEqual({ otpId: 'otp-1234', formState: 'state-abc' });
    expect(extractOtpParams(validationPage('webtoapp', false))).toBeNull();
    expect(extractOtpParams('<div data-strong-authentication-payload="{pas du json}">')).toBeNull();
    expect(extractOtpParams('<div data-strong-authentication-payload="{&quot;challenges&quot;:[]}">')).toBeNull();
    expect(extractMfaType(validationPage())).toBe('webtoapp');
    expect(extractMfaType(validationPage('sms'))).toBe('sms');
    expect(extractMfaType('<html></html>')).toBeNull();
  });
});

describe('liste des comptes', () => {
  it('lit les montants affichés à la française', () => {
    expect(parseFrAmount('20 810,50 €')).toBe(20_810.5);
    expect(parseFrAmount('20&nbsp;810,50 €')).toBe(20_810.5);
    expect(parseFrAmount('−94 959,82 €')).toBe(-94_959.82);
    expect(parseFrAmount('1.234,56')).toBe(1_234.56);
    expect(parseFrAmount('12')).toBe(12);
    expect(parseFrAmount('n/a')).toBeNull();
  });

  it('garde les comptes BoursoBank, avec leur rubrique, sans promotions ni banques agrégées', () => {
    const accounts = parseAccountList(accountListPage());
    expect(accounts.map((a) => [a.id, a.kind, a.section, a.name, a.balance])).toEqual([
      [CAV_ID, 'cav', 'bank', 'Compte courant', 20_810.5],
      [LDD_ID, 'epargne/ldd', 'savings', 'LDD Solidaire', 11_010],
      [ORD_ID, 'ord', 'trading', 'Compte titres', 1_520],
      [PEA_ID, 'pea', 'trading', 'PEA', 30_250.75],
      ['c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0', 'credit/immo', 'loan', 'Prêt immobilier', -94_959.82],
    ]);
    expect(parseAccountList('<html></html>')).toEqual([]);
  });

  it.each([
    ['cav', 'bank', 'courant'],
    ['epargne/ldd', 'savings', 'livret'],
    ['epargne/livret-a', 'savings', 'livret'],
    ['pea', 'trading', 'pea'],
    ['pea-pme', 'trading', 'pea'],
    ['ord', 'trading', 'cto'],
    ['assurance-vie', 'savings', 'assurance_vie'],
    ['per', 'savings', 'per'],
    ['credit/conso', 'loan', null],
    ['pret', 'other', null],
    ['inconnu', 'savings', 'livret'],
    ['inconnu', 'trading', 'cto'],
    ['inconnu', 'bank', 'courant'],
    ['inconnu', 'other', null],
  ] as const)('%s (%s) → %s', (kind, section, expected) => {
    expect(bbAccountType({ kind, section })).toBe(expected);
  });

  it('ne lit des positions que pour les PEA et comptes-titres', () => {
    expect(isTradingAccount({ kind: 'pea', section: 'trading' })).toBe(true);
    expect(isTradingAccount({ kind: 'ord', section: 'trading' })).toBe(true);
    expect(isTradingAccount({ kind: 'cav', section: 'bank' })).toBe(false);
  });
});

describe('parseTradingSummary', () => {
  it('lit espèces, versements, date d’ouverture et positions avec ISIN et PRU', () => {
    expect(parseTradingSummary(tradingSummary())).toEqual({
      cashEur: 475,
      contributionEur: 1_400,
      activationDate: '2022-02-18',
      positions: [
        { name: 'AMUNDI MSCI WORLD', symbol: '1rTCW8', isin: 'FR0010315770', quantity: 10, unitPriceEur: 104.5, buyPriceEur: 95.2 },
      ],
      warnings: [],
    });
  });

  it('valorise en euros une ligne cotée en devise à partir de sa valorisation', () => {
    const usd = position({
      label: 'APPLE',
      isin: 'US0378331005',
      currency: 'USD',
      last: { currency: 'USD', decimals: 2, value: 200 },
      buyingPrice: { currency: 'USD', decimals: 2, value: 150 },
      amount: { currency: 'EUR', decimals: 2, value: 1_800 },
      quantity: { decimals: 0, value: 10 },
    });
    const [p] = parseTradingSummary(tradingSummary([usd])).positions;
    // 1 800 € / 10 = 180 €/titre ; le PRU suit le même taux (180/200).
    expect(p.unitPriceEur).toBe(180);
    expect(p.buyPriceEur).toBeCloseTo(150 * (180 / 200), 10);
  });

  it('signale sans la valoriser à 0 une ligne sans cours en euros ni quantité lisible', () => {
    const noEur = position({ label: 'SANS COURS', last: { currency: 'USD', value: 5 }, amount: { currency: 'USD', value: 50 } });
    const noQty = position({ label: 'SANS QUANTITÉ', quantity: { value: 0 } });
    const r = parseTradingSummary(tradingSummary([noEur, noQty, position()]));
    expect(r.positions.map((p) => p.name)).toEqual(['AMUNDI MSCI WORLD']);
    expect(r.warnings).toEqual([
      'Position ignorée (SANS COURS) : cours en euros introuvable',
      'Position ignorée (SANS QUANTITÉ, quantité illisible)',
    ]);
  });

  it('accepte un cours nul réel, une valorisation seule et des champs bruts', () => {
    const delisted = position({ label: 'RADIÉE', last: { currency: 'EUR', value: 0 }, amount: { currency: 'EUR', value: 0 }, buyingPrice: { currency: 'EUR', value: 0 } });
    const amountOnly = position({ label: 'SANS DERNIER', last: undefined, amount: 300, quantity: 4, isin: 'pas-un-isin' });
    const r = parseTradingSummary({ items: tradingSummary([delisted, amountOnly]) });
    expect(r.positions).toEqual([
      expect.objectContaining({ name: 'RADIÉE', unitPriceEur: 0, buyPriceEur: undefined }),
      expect.objectContaining({ name: 'SANS DERNIER', unitPriceEur: 75, isin: undefined, quantity: 4 }),
    ]);
  });

  it('tolère une réponse vide ou des espèces dans une autre devise', () => {
    expect(parseTradingSummary(null)).toEqual({ cashEur: null, contributionEur: null, activationDate: null, positions: [], warnings: [] });
    const r = parseTradingSummary(tradingSummary([], { cash: { currency: 'USD', value: 5 }, activationDate: 'bientôt' }));
    expect(r.cashEur).toBeNull();
    expect(r.activationDate).toBeNull();
  });
});

describe('bbBuildAccounts', () => {
  const list = (): BbAccount[] => parseAccountList(accountListPage());

  it('convertit les comptes, avec positions, versements PEA et date d’ouverture', () => {
    const summary = parseTradingSummary(tradingSummary());
    const accounts = bbBuildAccounts(list(), { [ORD_ID]: summary, [PEA_ID]: summary });
    expect(accounts.map((a) => [a.externalId, a.type, a.cashBalanceEur, a.holdings.length])).toEqual([
      [`boursobank-${CAV_ID}`, 'courant', 20_810.5, 0],
      [`boursobank-${LDD_ID}`, 'livret', 11_010, 0],
      [`boursobank-${ORD_ID}`, 'cto', 475, 1],
      [`boursobank-${PEA_ID}`, 'pea', 475, 1],
    ]);
    expect(accounts[2]).toMatchObject({ institution: 'BoursoBank', openingDate: '2022-02-18' });
    expect(accounts[2].peaDepositsEur).toBeUndefined();
    expect(accounts[3].peaDepositsEur).toBe(1_400);
  });

  it('laisse de côté un compte-titres sans résumé et un compte sans solde lisible', () => {
    const accounts = list().map((a) => (a.id === CAV_ID ? { ...a, balance: null } : a));
    const out = bbBuildAccounts(accounts, {
      [ORD_ID]: { ...parseTradingSummary(tradingSummary()), cashEur: null, contributionEur: null, activationDate: null },
    });
    expect(out.map((a) => a.externalId)).toEqual([`boursobank-${LDD_ID}`, `boursobank-${ORD_ID}`]);
    expect(out[1]).toMatchObject({ cashBalanceEur: 0 });
    expect(out[1].openingDate).toBeUndefined();
  });
});

describe('connexion', () => {
  /** Routes d'une connexion réussie ; `home` = page d'accueil après le mot de passe. */
  function loginRoutes(over: { home?: string; post?: Response; second?: string } = {}) {
    let connexion = 0;
    return mockFetch([
      ['/connexion/clavier-virtuel', text(keypadPage())],
      ['/connexion/saisie-mot-de-passe', over.post ?? text('')],
      ['/connexion/', () => text(connexion++ === 0 ? cookiePage() : over.second ?? loginPage())],
      ['/securisation/validation', text(validationPage())],
      ['/securisation', text('')],
      ['/session/challenge/startwebtoapp/', json({ success: true })],
      [HOME, text(over.home ?? dashboardPage())],
    ]);
  }

  const post = (calls: FetchCall[]) => calls.find((c) => c.url.endsWith('/connexion/saisie-mot-de-passe'))!;

  it('pose les cookies, tape le mot de passe sur le clavier et ouvre la session', async () => {
    const calls = loginRoutes();
    expect(await bbLogin(' 12345678 ', '90817263')).toEqual({ status: 'ok' });
    expect(__nativeCookies).toEqual([
      { url: `${BB_BASE}/`, cookie: `__brs_mit=${BRS_MIT}; domain=.clients.boursobank.com; path=/` },
      { url: `${BB_BASE}/`, cookie: 'brsDomainMigration=migrated; domain=.clients.boursobank.com; path=/' },
    ]);
    const body = post(calls).init!.body as FormData;
    expect(post(calls).init!.method).toBe('POST');
    expect(body.get('form[clientNumber]')).toBe('12345678');
    expect(body.get('form[password]')).toBe([9, 0, 8, 1, 7, 2, 6, 3].map(keyOf).join('|'));
    expect(body.get('form[matrixRandomChallenge]')).toBe(CHALLENGE);
    expect(body.get('form[_token]')).toBe(FORM_TOKEN);
    expect(calls.map((c) => c.url.replace(BB_BASE, ''))).toEqual([
      '/connexion/',
      '/connexion/',
      '/connexion/clavier-virtuel?_hinclude=1',
      '/connexion/saisie-mot-de-passe',
      '/',
    ]);
  });

  it('réutilise une session encore ouverte', async () => {
    const calls = loginRoutes({ second: dashboardPage() });
    expect(await bbLogin('1', '1')).toEqual({ status: 'ok' });
    expect(calls).toHaveLength(2);
  });

  it('se passe du cookie quand la première page donne directement le formulaire', async () => {
    mockFetch([
      ['/connexion/clavier-virtuel', text(keypadPage())],
      ['/connexion/saisie-mot-de-passe', text('')],
      ['/connexion/', text(loginPage())],
      [HOME, text(dashboardPage())],
    ]);
    expect(await bbLogin('1', '1')).toEqual({ status: 'ok' });
    expect(__nativeCookies).toEqual([]);
  });

  it('demande la validation dans l’app quand BoursoBank renvoie vers /securisation', async () => {
    const calls = loginRoutes({ home: securisationRedirectPage() });
    const result = await bbLogin('1', '1');
    expect(result).toEqual({
      status: 'mfa',
      handle: { apiUrl: API_URL, userHash: USER_HASH, otpId: 'otp-1234', formState: 'state-abc', formToken: 'mfa-token' },
    });
    const start = calls.find((c) => c.url.includes('startwebtoapp'))!;
    expect(start.url).toBe(`${API_URL}/fr-FR/_user_/_${USER_HASH}_/session/challenge/startwebtoapp/otp-1234`);
    expect(JSON.parse(String(start.init!.body))).toEqual({ formState: 'state-abc' });
  });

  it.each([
    ['mot de passe refusé', { post: text('<p>Identifiant ou mot de passe invalide</p>') }, 'Identifiant ou mot de passe BoursoBank invalide'],
    ['erreur serveur', { post: text('', 500) }, 'BoursoBank : réponse HTTP 500'],
    ['ni tableau de bord ni sécurisation', { home: '<html>accueil</html>' }, 'Identifiant ou mot de passe BoursoBank invalide'],
    ['page de connexion sans jeton', { second: '<html></html>' }, 'page inattendue'],
  ])('échoue proprement : %s', async (_label, over, message) => {
    loginRoutes(over);
    await expect(bbLogin('1', '1')).rejects.toThrow(message);
  });

  it('refuse un mot de passe non numérique sans rien envoyer', async () => {
    const calls = loginRoutes();
    await expect(bbLogin('1', 'abc')).rejects.toThrow('ne contient que des chiffres');
    expect(calls).toEqual([]);
  });

  it('remonte une erreur HTTP et un clavier sans défi', async () => {
    mockFetch([['/connexion/', text('', 503)]]);
    await expect(bbLogin('1', '1')).rejects.toThrow('BoursoBank : réponse HTTP 503');
    mockFetch([
      ['/connexion/clavier-virtuel', text(keypadPage(KEYPAD_LAYOUT, KEYPAD_SVGS, null))],
      ['/connexion/', text(loginPage())],
    ]);
    await expect(bbLogin('1', '1')).rejects.toThrow('clavier virtuel');
  });

  it('exige le module natif de cookies (ancien build) et signale un cookie refusé', async () => {
    expect(nativeCookiesAvailable()).toBe(true);
    delete __nativeModules.NativeCookies;
    expect(nativeCookiesAvailable()).toBe(false);
    loginRoutes();
    await expect(bbLogin('1', '1')).rejects.toThrow('module natif de cookies');
    __nativeModules.NativeCookies = { setCookie: async () => false };
    loginRoutes();
    await expect(bbLogin('1', '1')).rejects.toThrow('Cookie refusé par le système');
  });

  it.each([
    ['validation par SMS', validationPage('sms'), 'validation par sms, non gérée'],
    ['page sans défi', validationPage('webtoapp', false), 'page inattendue'],
    ['page inconnue', '<html>consentement</html>', 'page inattendue'],
  ])('échoue sur une sécurisation non gérée : %s', async (_label, page, message) => {
    mockFetch([
      ['/connexion/clavier-virtuel', text(keypadPage())],
      ['/connexion/saisie-mot-de-passe', text('')],
      ['/connexion/', text(loginPage())],
      ['/securisation/validation', text(page)],
      ['/securisation', text('')],
      [HOME, text(securisationRedirectPage())],
    ]);
    await expect(bbLogin('1', '1')).rejects.toThrow(message);
  });
});

describe('validation dans l’app BoursoBank', () => {
  const handle: BbMfaHandle = { apiUrl: API_URL, userHash: USER_HASH, otpId: 'otp-1', formState: 'fs', formToken: 'tok' };

  it('signale un démarrage refusé', async () => {
    mockFetch([['startwebtoapp', json({ success: false })]]);
    await expect(bbStartMfa(handle)).rejects.toThrow('Validation BoursoBank impossible (HTTP 200)');
    mockFetch([['startwebtoapp', text('', 403)]]);
    await expect(bbStartMfa(handle)).rejects.toThrow('HTTP 403');
  });

  it('attend l’approbation puis valide le formulaire de sécurisation', async () => {
    let checks = 0;
    const calls = mockFetch([
      ['checkwebtoapp', () => json({ success: ++checks >= 2 })],
      ['/securisation/validation', text('')],
      [HOME, text(dashboardPage())],
    ]);
    await bbAwaitMfa(handle, { intervalMs: 0 });
    expect(checks).toBe(2);
    expect(calls[0].url).toBe(`${API_URL}/_user_/_${USER_HASH}_/session/challenge/checkwebtoapp/otp-1`);
    const validation = calls.find((c) => c.url.endsWith('/securisation/validation'))!;
    expect(validation.init).toMatchObject({ method: 'POST', body: 'form%5B_token%5D=tok' });
  });

  it.each([
    ['QR code demandé', [['checkwebtoapp', json({ success: false, qrcode: 'data:...' })]], 'QR code'],
    ['erreur HTTP', [['checkwebtoapp', text('', 401)]], 'HTTP 401'],
    [
      'pas de session après validation',
      [['checkwebtoapp', json({ success: true })], ['/securisation/validation', text('')], [HOME, text('<html></html>')]],
      'page inattendue',
    ],
  ] as const)('échoue : %s', async (_label, routes, message) => {
    mockFetch(routes as any);
    await expect(bbAwaitMfa(handle, { intervalMs: 0 })).rejects.toThrow(message);
  });

  it('s’arrête sur annulation ou délai dépassé', async () => {
    mockFetch([['checkwebtoapp', json({ success: false })]]);
    await expect(bbAwaitMfa(handle, { intervalMs: 0, shouldAbort: () => true })).rejects.toThrow('Connexion annulée');
    await expect(bbAwaitMfa(handle, { intervalMs: 0, timeoutMs: -1 })).rejects.toThrow('Délai dépassé');
  });
});

describe('bbFetchPortfolio', () => {
  it('lit les comptes et les résumés, et continue quand un résumé échoue', async () => {
    const calls = mockFetch([
      [`/trading/accounts/summary/${ORD_ID}`, json(tradingSummary())],
      [`/trading/accounts/summary/${PEA_ID}`, text('', 500)],
      ['/dashboard/liste-comptes', text(accountListPage())],
      [HOME, text(dashboardPage())],
    ]);
    const r = await bbFetchPortfolio();
    expect(r.accounts).toHaveLength(5);
    expect(Object.keys(r.summaries)).toEqual([ORD_ID]);
    expect(r.warnings).toEqual(['Positions de « PEA » indisponibles (HTTP 500) : compte non mis à jour']);
    expect(calls.find((c) => c.url.includes(ORD_ID))!.url).toBe(
      `${API_URL}/_user_/_${USER_HASH}_/trading/accounts/summary/${ORD_ID}?_host=tradingboard.boursobank.com&position=ACCOUNTING&responseFormat=true`
    );
  });

  it('échoue sans session ou sans compte, et sans identifiant d’utilisateur ne lit pas les positions', async () => {
    mockFetch([[HOME, text(loginPage())]]);
    await expect(bbFetchPortfolio()).rejects.toThrow('Session BoursoBank expirée');
    mockFetch([
      ['/dashboard/liste-comptes', text('<html></html>')],
      [HOME, text(dashboardPage())],
    ]);
    await expect(bbFetchPortfolio()).rejects.toThrow('Aucun compte BoursoBank');
    mockFetch([
      ['/dashboard/liste-comptes', text(accountListPage())],
      [HOME, text(dashboardPage(null))],
    ]);
    const r = await bbFetchPortfolio();
    expect(r.summaries).toEqual({});
    expect(r.warnings).toHaveLength(2);
  });
});
