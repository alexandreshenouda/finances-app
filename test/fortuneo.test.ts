/** Tests du connecteur Fortuneo (`src/lib/connectors/fortuneo.ts`) : PKCE, connexion avec et sans
 *  code SMS (sur `fetch` simulé, réponses calquées sur ce qu'attend le client web Fortuneo),
 *  lecture des comptes / assurances-vie / positions et passage aux comptes de l'application. */
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  base64,
  EQUIPMENT_QUERY,
  ftAccountType,
  ftBuildAccounts,
  ftCodeChallenge,
  ftCodeVerifier,
  ftFetchPortfolio,
  ftSendSms,
  ftStartLogin,
  ftSubmitSms,
  num,
  parseEquipment,
  parseLifeInsurance,
  parseMarketPortfolio,
  splitSetCookie,
  urlParams,
  type FtAccount,
  type FtSession,
  type FtSnapshot,
} from '@/lib/connectors/fortuneo';
import { json, mockFetch, type FetchCall } from './http';

afterEach(() => vi.unstubAllGlobals());

const PORTAL = 'https://mabanque.fortuneo.fr';
const API = 'https://api.fortuneo.fr';
const ENV = json({ apigeeUrl: API, apigeeApiKey: 'PUBLIC-KEY', sessionId: true, env: 'PROD' });

const headersOf = (c: FetchCall) => (c.init?.headers ?? {}) as Record<string, string>;
const formOf = (c: FetchCall) => new URLSearchParams(String(c.init?.body ?? ''));

/** Redirection 302 vers l'espace client, `Location` donné. */
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
/** Réponse du POST d'identifiants telle que la reçoit le client web : 200 + `Location`. */
const withLocation = (location: string) => new Response('', { status: 200, headers: { location } });

// Forme relevée sur un compte réel (2026-12-02), valeurs inventées.
const SCA_REQUIRED = json(
  {
    sca_tmp_token: 'tmp-token',
    error: 'access_denied',
    error_code: 'SCA_REQUESTED',
    sca_medias: [{ priority: 1, type_media: 'SMS', numero_masque: '06 •• •• •• 12', numero_crypte: 'ENC-1' }],
    operationId: 'op-42',
  },
  403
);

const tokenOk = () =>
  // Forme relevée sur un compte réel : jeton dans le corps, session dans les cookies (15 min).
  new Response(
    '{"access_token":"jwt","expires_in":"900","firstAccess":"false","previousAuthenticationDate":"0","accessCode":"123","firstname":"Marie","surname":"Dupont"}',
    {
      status: 200,
      headers: [
        ['content-type', 'application/json'],
        ['set-cookie', 'SESSION=abc; Domain=.fortuneo.fr; Max-Age=900; Path=/; Secure; HttpOnly; SameSite=Lax'],
        ['set-cookie', 'XSRF=x1; Expires=Wed, 02 Dec 2026 12:00:00 GMT; Path=/'],
      ],
    }
  );

describe('PKCE', () => {
  it('reproduit le code_challenge S256 du client web (base64 standard) — vecteur RFC 7636', () => {
    // RFC 7636, annexe B : même empreinte, encodée en base64url par la RFC.
    const challenge = ftCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
    expect(challenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw+cM=');
    expect(challenge.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    );
  });

  it('concorde avec node:crypto et produit un verifier conforme', () => {
    const v = ftCodeVerifier();
    expect(v).toMatch(/^[0-9a-f]{64}$/);
    expect(ftCodeVerifier()).not.toBe(v);
    expect(ftCodeVerifier(new Uint8Array([0, 15, 255]))).toBe('000fff');
    expect(ftCodeChallenge(v)).toBe(createHash('sha256').update(v).digest('base64'));
  });

  it('encode en base64 toutes les longueurs de reste', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'abcd', 'Fortuneo €']) {
      const bytes = new TextEncoder().encode(s);
      expect(base64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    }
  });
});

describe('utilitaires', () => {
  it('lit les paramètres du fragment et de la requête', () => {
    const p = urlParams(`${PORTAL}/mon-espace?x=1#session_id=S1&state=z`);
    expect(p.get('session_id')).toBe('S1');
    expect(p.get('x')).toBe('1');
    expect(urlParams(`${PORTAL}/mon-espace?code=C#`).get('code')).toBe('C');
    expect(urlParams(null).toString()).toBe('');
  });

  it('découpe un set-cookie replié sans casser les dates', () => {
    expect(splitSetCookie('A=1; Expires=Wed, 02 Dec 2026 12:00:00 GMT; Path=/, B=2; Path=/')).toEqual([
      'A=1; Expires=Wed, 02 Dec 2026 12:00:00 GMT; Path=/',
      'B=2; Path=/',
    ]);
  });

  it('lit nombres JSON et montants à la française', () => {
    expect(num(12.5)).toBe(12.5);
    expect(num('1 234,56')).toBe(1234.56);
    expect(num('1 234,5 €')).toBe(1234.5);
    expect(num('-3,2 %')).toBe(-3.2);
    for (const bad of ['-', '', 'abc', null, undefined, Number.NaN]) expect(num(bad)).toBeUndefined();
  });
});

describe('connexion', () => {
  it('sans authentification forte : authorize → identifiants → token, PKCE cohérent', async () => {
    const calls = mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=SID-1&error_uri=x`)],
      ['/oauth-pkce/authorization-code', withLocation(`${PORTAL}/mon-espace#code=AUTH-CODE`)],
      ['/oauth-pkce/token', tokenOk()],
    ]);
    const r = await ftStartLogin(' 12345678 ', 'secret');
    expect(r.status).toBe('ok');

    const authorize = calls.find((c) => c.url.includes('/authorize'))!;
    const q = new URL(authorize.url).searchParams;
    expect(q.get('client_id')).toBe('PUBLIC-KEY');
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(q.get('redirect_uri')).toBe(`${PORTAL}/mon-espace`);

    const login = calls.find((c) => c.url.includes('/authorization-code'))!;
    expect(login.url).toContain('session_id=SID-1');
    expect(Object.fromEntries(formOf(login))).toEqual({ access_code: '12345678', password: 'secret', space: 'PART' });
    expect(headersOf(login).apikey).toBe('PUBLIC-KEY');

    const token = formOf(calls.find((c) => c.url.includes('/token'))!);
    expect(token.get('code')).toBe('AUTH-CODE');
    expect(token.get('grant_type')).toBe('authorization_code');
    expect(token.get('client_id')).toBe('PUBLIC-KEY');
    // Le verifier envoyé au token est bien celui dont le challenge est parti à authorize.
    expect(ftCodeChallenge(token.get('code_verifier')!)).toBe(q.get('code_challenge'));

    const session = (r as { session: FtSession }).session;
    expect(session.cookieHeader()).toBe('SESSION=abc; XSRF=x1');
  });

  it('accepte une redirection déjà suivie (natif) : session_id et code lus dans res.url', async () => {
    const followed = (url: string) => () => {
      const res = new Response('<html/>', { status: 200 });
      Object.defineProperty(res, 'url', { value: url });
      return res;
    };
    mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', followed(`${PORTAL}/mon-espace#session_id=SID-2`)],
      ['/oauth-pkce/authorization-code', followed(`${PORTAL}/mon-espace?code=C2`)],
      ['/oauth-pkce/token', tokenOk()],
    ]);
    expect((await ftStartLogin('1', 'p')).status).toBe('ok');
  });

  it('avec code SMS : demande, envoi au premier média, validation sur la même session', async () => {
    let attempts = 0;
    const calls = mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=SID-3`)],
      ['/oauth-pkce/authorization-code', () => (++attempts === 1 ? SCA_REQUIRED.clone() : withLocation(`${PORTAL}/mon-espace#code=C3`))],
      ['/security/operation/otp', json({})],
      ['/oauth-pkce/token', tokenOk()],
    ]);
    const r = await ftStartLogin('12345678', 'secret');
    if (r.status !== 'sca') throw new Error('SCA attendue');
    expect(r.handle.media).toEqual({ value: 'ENC-1', masked: '06 •• •• •• 12', type: 'SMS' });

    await ftSendSms(r.handle);
    const otp = calls.find((c) => c.url.includes('/otp'))!;
    expect(headersOf(otp).Authorization).toBe('Bearer tmp-token');
    expect(JSON.parse(String(otp.init?.body))).toEqual({
      operationId: 'op-42',
      valueMedia: 'ENC-1',
      typeMedia: 'SMS',
      template: 'FTOFROTP',
    });

    await ftSubmitSms(r.handle, ' 123456 ');
    const second = calls.filter((c) => c.url.includes('/authorization-code'))[1];
    expect(second.url).toContain('session_id=SID-3');
    expect(Object.fromEntries(formOf(second))).toEqual({
      access_code: '12345678',
      password: '123456',
      space: 'PART',
      authenticationMethod: 'SMS',
      operationId: 'op-42',
    });
    expect(formOf(calls.find((c) => c.url.includes('/token'))!).get('code')).toBe('C3');
  });

  it('signale un code SMS refusé (nouvel essai possible) et un envoi de SMS en échec', async () => {
    let attempts = 0;
    mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=S`)],
      ['/oauth-pkce/authorization-code', () => (++attempts === 1 ? SCA_REQUIRED.clone() : withLocation(`${PORTAL}/mon-espace#error=access_denied`))],
      ['/security/operation/otp', json({}, 500)],
    ]);
    const r = await ftStartLogin('1', 'p');
    if (r.status !== 'sca') throw new Error('SCA attendue');
    await expect(ftSubmitSms(r.handle, '000000')).rejects.toThrow('Code SMS refusé ou expiré');
    await expect(ftSendSms(r.handle)).rejects.toThrow('HTTP 500');
  });

  it.each([
    [json({ error: 'access_denied' }, 400), 'Identifiant ou mot de passe Fortuneo refusé'],
    [json({ error_description: 'password_expired' }, 400), 'Mot de passe Fortuneo expiré'],
    [json({ error_code: 'FINGERPRINT_NOT_FOUND' }, 403), "empreinte d'appareil"],
    [json({ error_description: 'invalid session_id' }, 400), 'Session Fortuneo expirée'],
    [json({ ...{ sca_tmp_token: 't', operationId: 'o', sca_medias: [] } }, 403), 'Aucun téléphone enregistré'],
    [json({ error: 'server_error' }, 500), 'HTTP 500, server_error'],
  ])('traduit les refus de connexion (%#)', async (reply, message) => {
    mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=S`)],
      ['/oauth-pkce/authorization-code', reply],
    ]);
    await expect(ftStartLogin('1', 'p')).rejects.toThrow(message);
  });

  it('échoue clairement sans session_id, sans env.json exploitable ou si le token est refusé', async () => {
    mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace`)],
    ]);
    await expect(ftStartLogin('1', 'p')).rejects.toThrow('session_id absent');

    mockFetch([['/env.json', json({}, 503)]]);
    await expect(ftStartLogin('1', 'p')).rejects.toThrow('HTTP 503');
    mockFetch([['/env.json', json({ apigeeUrl: API })]]);
    await expect(ftStartLogin('1', 'p')).rejects.toThrow('format inattendu');

    mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=S`)],
      ['/oauth-pkce/authorization-code', withLocation(`${PORTAL}/mon-espace#code=C`)],
      ['/oauth-pkce/token', json({ error: 'invalid_grant' }, 400)],
    ]);
    await expect(ftStartLogin('1', 'p')).rejects.toThrow('Identifiant ou mot de passe Fortuneo refusé');
  });
});

// ─── Réponses de données ─────────────────────────────────────────────────────

const acc = (id: string, label: string, value: string, amount?: number | string, extra: object = {}) => ({
  id,
  label,
  accountNumber: `N${id}`,
  type: { label, value },
  ...(amount !== undefined ? { balance: { amount, currency: 'EUR' } } : {}),
  ...extra,
});

const EQUIPMENT = {
  data: {
    equipment: {
      financialPortfolio: {
        lifeInsurance: { accounts: [acc('av1', 'Fortuneo Vie', 'life-insurance', 30000)] },
        retirementSavingsPlan: { accounts: [] },
        shareSavingsPlan: { accounts: [acc('pea1', 'PEA', 'share-savings-plan', 12000)] },
        ordinarySecurities: { accounts: [acc('cto1', 'Compte-titres', 'ordinary-securities-account', 500)] },
        cash: { accounts: [acc('esp1', 'Compte espèces PEA', 'cash-account', 250.5), acc('esp2', 'Espèces', 'cash-account', 40)] },
      },
      banking: {
        current: { accounts: [acc('cc1', 'Compte courant', 'current-account', '1 520,30')] },
        savings: { accounts: [acc('la1', 'Livret +', 'plus-savings-account', 8000), { label: 'sans id' }] },
      },
    },
  },
};

const LIFE = {
  contractNumber: 'X1',
  estimatedBalance: 30000,
  paymentsCumulativeAmount: 25000,
  contractsFinancialInstrumentsList: [
    { valued: true, estimatedBalance: 20000, financialInstrument: { isEuroFund: true, financialInstrumentDescription: 'Fonds euros' } },
    {
      valued: true,
      unitsNumber: 50,
      unitCostPrice: 150,
      estimatedBalance: 9000,
      financialInstrument: { isinCode: 'LU1681043599', financialInstrumentDescription: 'Amundi MSCI World', netAssetValue: 180 },
    },
    // Versement en cours de valorisation : pas encore de parts.
    { valued: false, estimatedBalance: 500, financialInstrument: { isinCode: 'FR0010315770', financialInstrumentDescription: 'Lyxor MSCI World' } },
    { valued: true, estimatedBalance: 0, financialInstrument: {} },
  ],
};

const MARKET = {
  holdings: [
    { settlement: 'CASH', isin: 'FR0000120271', name: 'TotalEnergies', quantity: 10, unitCostPrice: 50, lastPrice: 60 },
    { settlement: 'DSO', isin: 'FR0000120271', name: 'TotalEnergies', quantity: 5, unitCostPrice: 56 },
    { settlement: 'CASH', instrument: { isin: 'IE00B4L5Y983', name: 'iShares Core MSCI World' }, quantity: '3', unitCostPrice: '80,5' },
    { settlement: 'CASH', name: 'Titre non coté', quantity: 2, valuation: 30 },
    { settlement: 'CASH', foo: 'bar' },
  ],
};

describe('lecture des réponses', () => {
  it('Equipment : comptes par groupe, montants à la française, comptes sans id ignorés', () => {
    const accounts = parseEquipment(EQUIPMENT);
    expect(accounts.map((a) => [a.id, a.group, a.balance])).toEqual([
      ['av1', 'lifeInsurance', 30000],
      ['pea1', 'pea', 12000],
      ['cto1', 'securities', 500],
      ['esp1', 'cash', 250.5],
      ['esp2', 'cash', 40],
      ['cc1', 'current', 1520.3],
      ['la1', 'savings', 8000],
    ]);
    expect(() => parseEquipment({ errors: [{}] })).toThrow('format inattendu');
  });

  it('type d’enveloppe : par type Fortuneo, sinon par groupe', () => {
    const a = (group: FtAccount['group'], typeValue?: string): FtAccount => ({ id: 'x', label: '', accountNumber: 'x', group, typeValue });
    expect(ftAccountType(a('savings', 'sme-share-savings-plan'))).toBe('pea');
    expect(ftAccountType(a('retirement', 'retirement-savings-plan'))).toBe('per');
    expect(ftAccountType(a('lifeInsurance', 'capitalisation'))).toBe('assurance_vie');
    expect(ftAccountType(a('savings', 'eco-savings-account'))).toBe('livret');
    expect(ftAccountType(a('current', 'inconnu'))).toBe('courant');
    expect(ftAccountType(a('cash'))).toBe('cto');
    expect(ftAccountType(a('retirement'))).toBe('per');
  });

  it('assurance-vie : fonds euros en liquidités, UC en lignes avec PRU, support non valorisé au solde', () => {
    const li = parseLifeInsurance(LIFE);
    expect(li.euroFundsEur).toBe(20000);
    expect(li.totalEur).toBe(30000);
    expect(li.paymentsEur).toBe(25000);
    expect(li.holdings).toEqual([
      {
        name: 'Amundi MSCI World',
        isin: 'LU1681043599',
        quantity: 50,
        unitPriceEur: 180,
        buyPriceEur: 150,
        sourceKey: 'fortuneo-uc:LU1681043599',
      },
      {
        name: 'Lyxor MSCI World',
        isin: 'FR0010315770',
        quantity: 1,
        unitPriceEur: 500,
        buyPriceEur: undefined,
        sourceKey: 'fortuneo-uc:FR0010315770',
      },
    ]);
    // Sans valeur liquidative : cours déduit du solde estimé.
    const noNav = parseLifeInsurance({
      contractsFinancialInstrumentsList: [{ unitsNumber: '4', estimatedBalance: '100,00', financialInstrument: { isinCode: 'bad', financialInstrumentDescription: 'SCPI X' } }],
    });
    expect(noNav.holdings[0]).toMatchObject({ name: 'SCPI X', isin: undefined, quantity: 4, unitPriceEur: 25 });
    expect(() => parseLifeInsurance({})).toThrow('format inattendu');
  });

  it('PEA / CTO : comptant + SRD regroupés (PRU pondéré), cours Yahoo pour les titres cotés', () => {
    const { holdings, skipped } = parseMarketPortfolio(MARKET);
    expect(skipped).toBe(1);
    expect(holdings).toEqual([
      {
        name: 'TotalEnergies',
        isin: 'FR0000120271',
        quantity: 15,
        unitPriceEur: 60,
        priceIsEstimate: undefined,
        priceSource: 'yahoo',
        buyPriceEur: (10 * 50 + 5 * 56) / 15,
      },
      {
        // Aucun cours dans la réponse : le PRU sert de repli, marqué comme estimation.
        name: 'iShares Core MSCI World',
        isin: 'IE00B4L5Y983',
        quantity: 3,
        unitPriceEur: 80.5,
        priceIsEstimate: true,
        priceSource: 'yahoo',
        buyPriceEur: 80.5,
      },
      {
        name: 'Titre non coté',
        isin: undefined,
        quantity: 2,
        unitPriceEur: 15,
        priceIsEstimate: undefined,
        priceSource: 'exchange',
        buyPriceEur: undefined,
      },
    ]);
    expect(parseMarketPortfolio({ data: { positions: [] } }).holdings).toEqual([]);
    expect(parseMarketPortfolio([]).holdings).toEqual([]);
    expect(() => parseMarketPortfolio({ total: 3 })).toThrow('format inattendu');
  });

  it('un cours connu sur la seconde ligne remplace l’estimation de la première', () => {
    const { holdings } = parseMarketPortfolio({
      holdings: [
        { isin: 'FR0000120271', name: 'T', quantity: 1, unitCostPrice: 40 },
        { isin: 'FR0000120271', name: 'T', quantity: 1, lastPrice: 61 },
      ],
    });
    expect(holdings[0]).toMatchObject({ quantity: 2, unitPriceEur: 61, priceIsEstimate: undefined, buyPriceEur: 40 });
  });
});

describe('forme réelle (compte vérifié le 2026-12-02 : courant + livrets)', () => {
  // Structure relevée par tools/fortuneo-probe.mjs (valeurs inventées) : montants en chaînes à
  // point décimal, `id` distinct du numéro de compte, enveloppes financières vides.
  const REAL = {
    data: {
      equipment: {
        financialPortfolio: {
          lifeInsurance: { accounts: [] },
          retirementSavingsPlan: { accounts: [] },
          shareSavingsPlan: { accounts: [] },
          ordinarySecurities: { accounts: [] },
          cash: { accounts: [] },
        },
        banking: {
          current: { accounts: [{ id: 'a1b2', label: 'Compte courant', accountNumber: '00012345678', type: { label: 'Compte courant', value: 'current-account' }, balance: { amount: '812.40', currency: 'EUR' } }] },
          savings: {
            accounts: [
              { id: 'c3d4', label: 'Livret A', accountNumber: '00087654321', type: { label: 'Livret A', value: 'a-savings-account' }, balance: { amount: '22950.00', currency: 'EUR' } },
              { id: 'e5f6', label: 'LDDS', accountNumber: '00011223344', type: { label: 'LDDS', value: 'eco-savings-account' }, balance: { amount: '12.07', currency: 'EUR' } },
            ],
          },
        },
      },
    },
  };

  it('donne un compte courant et deux livrets, repérés par leur numéro de compte', () => {
    const accounts = ftBuildAccounts({ accounts: parseEquipment(REAL), life: {}, market: {}, cashOf: {}, warnings: [] });
    expect(accounts.map((a) => [a.externalId, a.name, a.type, a.cashBalanceEur])).toEqual([
      ['fortuneo-00012345678', 'Compte courant', 'courant', 812.4],
      ['fortuneo-00087654321', 'Livret A', 'livret', 22950],
      ['fortuneo-00011223344', 'LDDS', 'livret', 12.07],
    ]);
  });

  it('n’appelle ni assurance-vie ni portefeuille quand il n’y en a pas', async () => {
    const calls = mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=S`)],
      ['/oauth-pkce/authorization-code', withLocation(`${PORTAL}/mon-espace#code=C`)],
      ['/oauth-pkce/token', tokenOk()],
      ['/account-items-bff/graphql', json(REAL)],
    ]);
    const r = await ftStartLogin('1', 'p');
    if (r.status !== 'ok') throw new Error('connexion attendue');
    const snap = await ftFetchPortfolio(r.session);
    expect(snap.accounts).toHaveLength(3);
    expect(snap.warnings).toEqual([]);
    expect(calls.filter((c) => /life-insurance|market-account/.test(c.url))).toEqual([]);
  });
});

describe('comptes de l’application', () => {
  const snap = (): FtSnapshot => ({
    accounts: parseEquipment(EQUIPMENT),
    life: { av1: parseLifeInsurance(LIFE) },
    market: { pea1: parseMarketPortfolio(MARKET) },
    cashOf: { pea1: 'Nesp1' },
    warnings: [],
  });

  it('fond le compte espèces dans son PEA, n’émet pas un compte dont le détail manque', () => {
    const out = ftBuildAccounts(snap());
    expect(out.map((a) => [a.externalId, a.type, a.cashBalanceEur, a.holdings.length])).toEqual([
      // AV : fonds euros + écart de valorisation (30000 − 20000 − 9000 − 500).
      ['fortuneo-Nav1', 'assurance_vie', 20500, 2],
      ['fortuneo-Npea1', 'pea', 250.5, 3],
      // cto1 : portefeuille indisponible → absent (ses lignes actuelles restent intactes).
      ['fortuneo-Nesp2', 'cto', 40, 0],
      ['fortuneo-Ncc1', 'courant', 1520.3, 0],
      ['fortuneo-Nla1', 'livret', 8000, 0],
    ]);
    expect(out.every((a) => a.institution === 'Fortuneo')).toBe(true);
  });

  it('PEA sans compte espèces rattaché : liquidités à 0, le compte espèces reste à part', () => {
    const s = snap();
    s.cashOf = {};
    const out = ftBuildAccounts(s);
    expect(out.find((a) => a.externalId === 'fortuneo-Npea1')?.cashBalanceEur).toBe(0);
    expect(out.some((a) => a.externalId === 'fortuneo-Nesp1')).toBe(true);
  });
});

describe('ftFetchPortfolio', () => {
  /** Session déjà ouverte (cookies posés) par une connexion simulée. */
  async function openSession(routes: Parameters<typeof mockFetch>[0]) {
    const calls = mockFetch([
      ['/env.json', ENV],
      ['/oauth-pkce/authorize', redirect(`${PORTAL}/mon-espace#session_id=S`)],
      ['/oauth-pkce/authorization-code', withLocation(`${PORTAL}/mon-espace#code=C`)],
      ['/oauth-pkce/token', tokenOk()],
      ...routes,
    ]);
    const r = await ftStartLogin('1', 'p');
    if (r.status !== 'ok') throw new Error('connexion attendue');
    return { session: r.session, calls };
  }

  it('lit comptes, contrat d’assurance-vie, positions et compte espèces rattaché, avec la session', async () => {
    const { session, calls } = await openSession([
      [
        '/account-items-bff/graphql',
        (_url, init) =>
          String(init?.body).includes('accountAdditionalInfos')
            ? json({ data: { accountAdditionalInfos: { associatedCashAccount: 'Nesp1' } } })
            : json(EQUIPMENT),
      ],
      ['/life-insurance/v1/accounts/av1', json(LIFE)],
      ['/market-account/v2/accounts/pea1/portfolio', json(MARKET)],
      ['/market-account/v2/accounts/cto1/portfolio', json({ message: 'boom' }, 500)],
    ]);
    const snapshot = await ftFetchPortfolio(session);
    expect(snapshot.cashOf).toEqual({ pea1: 'Nesp1' });
    expect(Object.keys(snapshot.life)).toEqual(['av1']);
    expect(snapshot.market.pea1.holdings).toHaveLength(3);
    expect(snapshot.warnings).toEqual([
      'PEA : 1 position non reconnue ignorée (voir le journal de debug)',
      'Compte-titres non mis à jour : Fortuneo : erreur HTTP 500',
    ]);

    const equipment = calls.find((c) => c.url === `${API}/account-items-bff/graphql`)!;
    expect(JSON.parse(String(equipment.init?.body)).operationName).toBe('Equipment');
    // Session portée par les cookies + clé d'API publique, comme le client web.
    expect(headersOf(equipment).Cookie).toBe('SESSION=abc; XSRF=x1');
    expect(headersOf(equipment).apikey).toBe('PUBLIC-KEY');
    expect(equipment.init?.credentials).toBe('include');
  });

  it('envoie la requête Equipment validée sur un vrai compte : champs en ligne, sans fragment', async () => {
    const { session, calls } = await openSession([['/account-items-bff/graphql', json({ data: { equipment: {} } })]]);
    expect((await ftFetchPortfolio(session)).accounts).toEqual([]);
    const body = JSON.parse(String(calls.find((c) => c.url.includes('graphql'))!.init?.body));
    expect(body.query).toBe(EQUIPMENT_QUERY);
    // Un fragment au type deviné (`on Account`) faisait refuser toute la requête (HTTP 400).
    expect(body.query).not.toMatch(/fragment|\.\.\./);
    for (const group of ['lifeInsurance', 'retirementSavingsPlan', 'shareSavingsPlan', 'ordinarySecurities', 'cash', 'current', 'savings']) {
      expect(body.query).toMatch(new RegExp(`${group} \\{ accounts \\{ id label accountNumber type \\{ label value \\} balance \\{ amount currency \\} \\} \\}`));
    }
  });

  it('remonte la raison d’un refus GraphQL (HTTP 400 + errors) au lieu d’un simple « HTTP 400 »', async () => {
    const { session } = await openSession([
      ['/account-items-bff/graphql', json({ errors: [{ message: 'Unknown type "Account".', extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }] }, 400)],
    ]);
    await expect(ftFetchPortfolio(session)).rejects.toThrow('Fortuneo a refusé la requête Equipment : Unknown type "Account".');
  });

  it('signale une session expirée, et une erreur HTTP sans détail GraphQL', async () => {
    const expired = await openSession([['/account-items-bff/graphql', json({}, 401)]]);
    await expect(ftFetchPortfolio(expired.session)).rejects.toThrow('Session Fortuneo expirée');

    const broken = await openSession([['/account-items-bff/graphql', new Response('<html>Bad gateway</html>', { status: 502 })]]);
    await expect(ftFetchPortfolio(broken.session)).rejects.toThrow('Fortuneo : erreur HTTP 502');
  });

  it('refus GraphQL en HTTP 200 (data null) : même message ; erreurs partielles : données gardées', async () => {
    const refused = await openSession([['/account-items-bff/graphql', json({ data: null, errors: [{ message: 'boom' }] })]]);
    await expect(ftFetchPortfolio(refused.session)).rejects.toThrow('Fortuneo a refusé la requête Equipment : boom');

    const partial = await openSession([
      ['/account-items-bff/graphql', json({ data: EQUIPMENT.data, errors: [{ message: 'balance indisponible', path: ['equipment'] }] })],
      ['/life-insurance', json(LIFE)],
      ['/market-account', json(MARKET)],
    ]);
    expect((await ftFetchPortfolio(partial.session)).accounts.length).toBeGreaterThan(0);
  });

  it('compte espèces rattaché introuvable (requête refusée) : le portefeuille est quand même lu', async () => {
    const { session } = await openSession([
      [
        '/account-items-bff/graphql',
        (_url, init) =>
          String(init?.body).includes('accountAdditionalInfos')
            ? json({ errors: [{ message: 'Cannot query field "accountAdditionalInfos"' }] }, 400)
            : json(EQUIPMENT),
      ],
      ['/life-insurance', json(LIFE)],
      ['/market-account', json(MARKET)],
    ]);
    const snap = await ftFetchPortfolio(session);
    expect(snap.cashOf).toEqual({});
    expect(Object.keys(snap.market).length).toBeGreaterThan(0);
  });

  it('oublie un cookie expiré par le serveur', async () => {
    const { session } = await openSession([
      [
        '/account-items-bff/graphql',
        new Response(JSON.stringify({ data: { equipment: {} } }), { headers: { 'set-cookie': 'XSRF=; Max-Age=0; Path=/' } }),
      ],
    ]);
    await ftFetchPortfolio(session);
    expect(session.cookieHeader()).toBe('SESSION=abc');
  });
});
