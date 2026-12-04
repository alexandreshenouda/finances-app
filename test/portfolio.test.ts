/** Tests de la valorisation des comptes et des séries temporelles (`src/lib/portfolio.ts`). */
import { describe, expect, it } from 'vitest';
import {
  accountCurrentValue,
  accountGain,
  accountOwnedValue,
  accountShare,
  buildLatentGainSeries,
  buildSeries,
  holdingCurrency,
  holdingPerfPct,
  holdingValue,
  holdingValueEur,
  lastSnapshot,
  latentGainTotal,
  performanceSeries,
  periodStart,
  seriesDelta,
  toPerformanceSeries,
  type SeriesPoint,
} from '@/lib/portfolio';
import { RATES, account, holding, snapshot } from './factories';

describe('holdingCurrency', () => {
  it('privilégie la devise de la ligne, puis celle du compte, puis l’EUR', () => {
    const acc = account({ currency: 'CHF' });
    expect(holdingCurrency(holding({ accountId: acc.id, currency: 'USD' }), acc)).toBe('USD');
    expect(holdingCurrency(holding({ accountId: acc.id }), acc)).toBe('CHF');
    expect(holdingCurrency(holding({ accountId: acc.id }), undefined)).toBe('EUR');
    expect(holdingCurrency(holding({ accountId: acc.id }), account({}))).toBe('EUR');
  });
});

describe('holdingValue / holdingValueEur', () => {
  it('multiplie quantité × cours', () => {
    expect(holdingValue(holding({ accountId: 'a', quantity: 3, unitPrice: 12.5 }))).toBe(37.5);
  });

  it('vaut 0 tant que le cours est inconnu', () => {
    expect(holdingValue(holding({ accountId: 'a', quantity: 3 }))).toBe(0);
  });

  it('convertit en euros avec la devise effective de la ligne', () => {
    const acc = account({ currency: 'USD' });
    const line = holding({ accountId: acc.id, quantity: 10, unitPrice: 20 });
    expect(holdingValueEur(line, acc, RATES)).toBeCloseTo(160, 10); // 200 USD × 0,80
  });
});

describe('holdingPerfPct', () => {
  it('calcule la plus-value latente par rapport au PRU', () => {
    expect(holdingPerfPct(holding({ accountId: 'a', quantity: 1, buyPrice: 100, unitPrice: 125 }))).toBeCloseTo(25, 10);
    expect(holdingPerfPct(holding({ accountId: 'a', quantity: 1, buyPrice: 100, unitPrice: 80 }))).toBeCloseTo(-20, 10);
  });

  it('est indéfini sans PRU, sans cours ou avec un PRU nul', () => {
    expect(holdingPerfPct(holding({ accountId: 'a', unitPrice: 100 }))).toBeUndefined();
    expect(holdingPerfPct(holding({ accountId: 'a', buyPrice: 100 }))).toBeUndefined();
    expect(holdingPerfPct(holding({ accountId: 'a', buyPrice: 0, unitPrice: 100 }))).toBeUndefined();
  });
});

describe('accountCurrentValue', () => {
  it('somme les lignes et les liquidités quand il y a des lignes', () => {
    const acc = account({ cashBalance: 500 });
    const lines = [
      holding({ accountId: acc.id, quantity: 10, unitPrice: 100 }),
      holding({ accountId: acc.id, quantity: 2, unitPrice: 50 }),
    ];
    expect(accountCurrentValue(acc, lines, [], RATES)).toBe(1600);
  });

  it('ignore les lignes des autres comptes', () => {
    const acc = account({});
    const lines = [holding({ accountId: 'autre', quantity: 10, unitPrice: 100 })];
    expect(accountCurrentValue(acc, lines, [], RATES)).toBe(0);
  });

  it('convertit liquidités et lignes dans la devise du compte', () => {
    const acc = account({ currency: 'USD', cashBalance: 100 });
    const lines = [holding({ accountId: acc.id, quantity: 1, unitPrice: 900 })];
    expect(accountCurrentValue(acc, lines, [], RATES)).toBeCloseTo(800, 10); // 1000 USD × 0,80
  });

  it('utilise les seules liquidités si le compte n’a aucune ligne', () => {
    const acc = account({ cashBalance: 750 });
    expect(accountCurrentValue(acc, [], [], RATES)).toBe(750);
  });

  it('retombe sur le dernier snapshot sans ligne ni solde', () => {
    const acc = account({});
    const snaps = [
      snapshot({ accountId: acc.id, date: '2024-01-01', value: 1000 }),
      snapshot({ accountId: acc.id, date: '2024-03-01', value: 1200 }),
      snapshot({ accountId: acc.id, date: '2024-02-01', value: 1100 }),
    ];
    expect(accountCurrentValue(acc, [], snaps, RATES)).toBe(1200);
  });

  it('vaut 0 sans aucune donnée', () => {
    expect(accountCurrentValue(account({}), [], [], RATES)).toBe(0);
  });

  it('préfère un solde à 0 explicite au dernier snapshot', () => {
    const acc = account({ cashBalance: 0 });
    const snaps = [snapshot({ accountId: acc.id, date: '2024-01-01', value: 1000 })];
    expect(accountCurrentValue(acc, [], snaps, RATES)).toBe(0);
  });
});

describe('accountShare / accountOwnedValue', () => {
  it('vaut 100 % si la quote-part est absente', () => {
    expect(accountShare(account({}))).toBe(1);
  });

  it('convertit le pourcentage en fraction et le borne à [0, 100]', () => {
    expect(accountShare(account({ ownershipPct: 50 }))).toBe(0.5);
    expect(accountShare(account({ ownershipPct: 0 }))).toBe(0);
    expect(accountShare(account({ ownershipPct: -10 }))).toBe(0);
    expect(accountShare(account({ ownershipPct: 150 }))).toBe(1);
  });

  it('n’applique la quote-part qu’à la valeur agrégée, pas à la valeur brute', () => {
    const acc = account({ ownershipPct: 40, cashBalance: 1000 });
    expect(accountCurrentValue(acc, [], [], RATES)).toBe(1000);
    expect(accountOwnedValue(acc, [], [], RATES)).toBeCloseTo(400, 10);
  });
});

describe('latentGainTotal', () => {
  it('somme gains et prix de revient pondérés par la quote-part, puis rapporte l’un à l’autre', () => {
    const a = account({});
    const sci = account({ ownershipPct: 50 });
    const cash = account({}); // aucune ligne avec PRU : ignoré
    const lines = [
      holding({ accountId: a.id, quantity: 10, buyPrice: 100, unitPrice: 130 }), // +300 sur 1000
      holding({ accountId: sci.id, quantity: 20, buyPrice: 100, unitPrice: 90 }), // -200 sur 2000, ×0,5
      holding({ accountId: cash.id, quantity: 5, unitPrice: 40 }),
    ];
    const total = latentGainTotal([a, sci, cash], lines, RATES);
    const gain = 300 - 200 * 0.5;
    const cost = 1000 + 2000 * 0.5;
    expect(total?.abs).toBeCloseTo(gain, 10);
    expect(total?.pct).toBeCloseTo((gain / cost) * 100, 10);
  });

  it('renvoie undefined sans aucune ligne avec PRU', () => {
    const a = account({});
    expect(latentGainTotal([a], [holding({ accountId: a.id, quantity: 1, unitPrice: 10 })], RATES)).toBeUndefined();
    expect(latentGainTotal([], [], RATES)).toBeUndefined();
  });
});

describe('accountGain', () => {
  it('agrège la plus-value des lignes ayant un PRU', () => {
    const acc = account({});
    const lines = [
      holding({ accountId: acc.id, quantity: 10, buyPrice: 100, unitPrice: 120 }), // +200 sur 1000
      holding({ accountId: acc.id, quantity: 5, buyPrice: 200, unitPrice: 180 }), // -100 sur 1000
    ];
    const gain = accountGain(acc, lines, RATES);
    expect(gain?.abs).toBeCloseTo(100, 10);
    expect(gain?.pct).toBeCloseTo(5, 10); // 100 / 2000
    expect(gain?.cost).toBeCloseTo(2000, 10);
  });

  it('ignore les lignes sans PRU plutôt que de les compter à zéro', () => {
    const acc = account({});
    const lines = [
      holding({ accountId: acc.id, quantity: 10, buyPrice: 100, unitPrice: 110 }),
      holding({ accountId: acc.id, quantity: 999, unitPrice: 50 }), // pas de PRU
    ];
    const gain = accountGain(acc, lines, RATES);
    expect(gain?.abs).toBeCloseTo(100, 10);
    expect(gain?.pct).toBeCloseTo(10, 10);
  });

  it('est indéfini si aucune ligne n’a de PRU', () => {
    const acc = account({});
    expect(accountGain(acc, [holding({ accountId: acc.id, quantity: 1, unitPrice: 10 })], RATES)).toBeUndefined();
    expect(accountGain(acc, [], RATES)).toBeUndefined();
  });

  it('convertit coût et gain dans la devise de la ligne', () => {
    const acc = account({ currency: 'USD' });
    const lines = [holding({ accountId: acc.id, quantity: 10, buyPrice: 100, unitPrice: 120 })];
    const gain = accountGain(acc, lines, RATES);
    expect(gain?.abs).toBeCloseTo(160, 10); // 200 USD × 0,80
    expect(gain?.pct).toBeCloseTo(20, 10); // le % est insensible à la devise
  });
});

describe('lastSnapshot', () => {
  it('renvoie le snapshot le plus récent du compte visé', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 1 }),
      snapshot({ accountId: 'b', date: '2024-12-01', value: 2 }),
      snapshot({ accountId: 'a', date: '2024-06-01', value: 3 }),
    ];
    expect(lastSnapshot('a', snaps)?.value).toBe(3);
    expect(lastSnapshot('inconnu', snaps)).toBeUndefined();
  });
});

describe('periodStart', () => {
  const today = '2024-06-15';

  it('recule du bon nombre de jours / mois / années', () => {
    expect(periodStart('1J', today)).toBe('2024-06-14');
    expect(periodStart('1S', today)).toBe('2024-06-08');
    expect(periodStart('1M', today)).toBe('2024-05-15');
    expect(periodStart('3M', today)).toBe('2024-03-15');
    expect(periodStart('6M', today)).toBe('2023-12-15');
    expect(periodStart('1A', today)).toBe('2023-06-15');
  });

  it('YTD démarre au 1er janvier de l’année courante', () => {
    expect(periodStart('YTD', today)).toBe('2024-01-01');
  });

  it('MAX n’a pas de borne de départ', () => {
    expect(periodStart('MAX', today)).toBeUndefined();
  });
});

describe('buildSeries', () => {
  it('renvoie une série vide sans snapshot pertinent', () => {
    expect(buildSeries(['a'], [], 'MAX', '2024-01-10')).toEqual([]);
    expect(buildSeries(['a'], [snapshot({ accountId: 'b', date: '2024-01-01', value: 5 })], 'MAX', '2024-01-10')).toEqual(
      []
    );
  });

  it('reporte la dernière valeur connue jour après jour (forward-fill)', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 100 }),
      snapshot({ accountId: 'a', date: '2024-01-03', value: 130 }),
    ];
    const points = buildSeries(['a'], snaps, 'MAX', '2024-01-04');
    expect(points).toEqual([
      { date: '2024-01-01', value: 100 },
      { date: '2024-01-02', value: 100 },
      { date: '2024-01-03', value: 130 },
      { date: '2024-01-04', value: 130 },
    ]);
  });

  it('somme plusieurs comptes mis à jour à des dates différentes', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 100 }),
      snapshot({ accountId: 'b', date: '2024-01-02', value: 50 }),
      snapshot({ accountId: 'a', date: '2024-01-03', value: 110 }),
    ];
    expect(buildSeries(['a', 'b'], snaps, 'MAX', '2024-01-03')).toEqual([
      { date: '2024-01-01', value: 100 },
      { date: '2024-01-02', value: 150 },
      { date: '2024-01-03', value: 160 },
    ]);
  });

  it('applique les pondérations par compte (quote-part SCI)', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 100 }),
      snapshot({ accountId: 'b', date: '2024-01-01', value: 200 }),
    ];
    const weights = new Map([
      ['a', 1],
      ['b', 0.5],
    ]);
    expect(buildSeries(['a', 'b'], snaps, 'MAX', '2024-01-01', weights)).toEqual([{ date: '2024-01-01', value: 200 }]);
  });

  it('ne remonte jamais avant le premier snapshot', () => {
    const snaps = [snapshot({ accountId: 'a', date: '2024-06-01', value: 100 })];
    const points = buildSeries(['a'], snaps, '1A', '2024-06-03');
    expect(points[0].date).toBe('2024-06-01');
    expect(points).toHaveLength(3);
  });

  it('tronque la série au début de la période demandée', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 100 }),
      snapshot({ accountId: 'a', date: '2024-06-01', value: 200 }),
    ];
    const points = buildSeries(['a'], snaps, '1S', '2024-06-08');
    expect(points[0]).toEqual({ date: '2024-06-01', value: 200 });
    expect(points[points.length - 1].date).toBe('2024-06-08');
  });

  it('échantillonne pour rester sous ~180 points sur les longues périodes', () => {
    const snaps = [snapshot({ accountId: 'a', date: '2014-01-01', value: 100 })];
    const points = buildSeries(['a'], snaps, 'MAX', '2024-01-01');
    expect(points.length).toBeLessThanOrEqual(182);
    expect(points[0].date).toBe('2014-01-01');
    expect(points[points.length - 1].date).toBe('2024-01-01'); // le dernier point est toujours aujourd'hui
  });

  it('renvoie une série vide si le premier snapshot est postérieur à aujourd’hui', () => {
    const snaps = [snapshot({ accountId: 'a', date: '2030-01-01', value: 100 })];
    expect(buildSeries(['a'], snaps, 'MAX', '2024-01-01')).toEqual([]);
  });
});

describe('seriesDelta', () => {
  it('compare le premier et le dernier point', () => {
    const points: SeriesPoint[] = [
      { date: '2024-01-01', value: 100 },
      { date: '2024-01-02', value: 90 },
      { date: '2024-01-03', value: 125 },
    ];
    const delta = seriesDelta(points);
    expect(delta.abs).toBe(25);
    expect(delta.pct).toBeCloseTo(25, 10);
  });

  it('n’a pas de % quand la base est nulle', () => {
    const delta = seriesDelta([
      { date: '2024-01-01', value: 0 },
      { date: '2024-01-02', value: 50 },
    ]);
    expect(delta.abs).toBe(50);
    expect(delta.pct).toBeUndefined();
  });

  it('rapporte la variation à la valeur absolue de la base (patrimoine net négatif)', () => {
    const delta = seriesDelta([
      { date: '2024-01-01', value: -200 },
      { date: '2024-01-02', value: -100 },
    ]);
    expect(delta.abs).toBe(100);
    expect(delta.pct).toBeCloseTo(50, 10); // une dette qui se réduit est une progression
  });

  it('vaut zéro sur une série trop courte', () => {
    expect(seriesDelta([])).toEqual({ abs: 0 });
    expect(seriesDelta([{ date: '2024-01-01', value: 10 }])).toEqual({ abs: 0 });
  });
});

describe('toPerformanceSeries', () => {
  it('démarre à 0 % et suit l’évolution relative', () => {
    const out = toPerformanceSeries([
      { date: '2024-01-01', value: 200 },
      { date: '2024-01-02', value: 250 },
      { date: '2024-01-03', value: 150 },
    ]);
    expect(out.map((p) => p.value)).toEqual([0, 25, -25]);
    expect(out.map((p) => p.rawValue)).toEqual([200, 250, 150]);
  });

  it('exprime même un point unique en pourcentage (jamais un montant brut)', () => {
    expect(toPerformanceSeries([{ date: '2024-01-01', value: 1234 }])).toEqual([
      { date: '2024-01-01', value: 0, rawValue: 1234 },
    ]);
    expect(toPerformanceSeries([])).toEqual([]);
  });

  it('prend comme base le premier point non nul, les précédents restant à 0 %', () => {
    const out = toPerformanceSeries([
      { date: '2024-01-01', value: 0 },
      { date: '2024-01-02', value: 100 },
      { date: '2024-01-03', value: 150 },
    ]);
    expect(out.map((p) => p.value)).toEqual([0, 0, 50]);
  });

  it('renvoie une série plate si toutes les valeurs sont nulles', () => {
    const out = toPerformanceSeries([
      { date: '2024-01-01', value: 0 },
      { date: '2024-01-02', value: 0 },
    ]);
    expect(out.map((p) => p.value)).toEqual([0, 0]);
  });

  it('reste orienté « hausse = positif » sur une base négative', () => {
    const out = toPerformanceSeries([
      { date: '2024-01-01', value: -100 },
      { date: '2024-01-02', value: -50 },
    ]);
    expect(out.map((p) => p.value)).toEqual([0, 50]);
  });
});

describe('buildLatentGainSeries', () => {
  const today = '2024-01-10';

  it('suit la +/- value latente et ignore les versements', () => {
    // Jour 1 : 1000 investis, +100. Jour 5 : versement de 1000 investi → valeur doublée,
    // gain inchangé : la courbe passe de 10 % à 5 %, pas de +100 % comme le solde.
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 1100, gain: 100, cost: 1000 }),
      snapshot({ accountId: 'a', date: '2024-01-05', value: 2100, gain: 100, cost: 2000 }),
      snapshot({ accountId: 'a', date: '2024-01-10', value: 2300, gain: 300, cost: 2000 }),
    ];
    const pts = buildLatentGainSeries(['a'], snaps, 'MAX', today);
    expect(pts[0]).toEqual({ date: '2024-01-01', value: 10, rawValue: 100 });
    expect(pts.find((p) => p.date === '2024-01-04')?.value).toBeCloseTo(10, 10); // forward-fill
    expect(pts.find((p) => p.date === '2024-01-05')?.value).toBeCloseTo(5, 10);
    expect(pts[pts.length - 1]).toEqual({ date: today, value: 15, rawValue: 300 });
  });

  it('agrège Σ gain / Σ coût entre comptes, pondérés par quote-part', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-09', value: 0, gain: 100, cost: 1000 }),
      snapshot({ accountId: 'b', date: '2024-01-09', value: 0, gain: -50, cost: 1000 }),
    ];
    const pts = buildLatentGainSeries(['a', 'b'], snaps, 'MAX', today, new Map([['b', 0.5]]));
    // (100 − 25) / (1000 + 500)
    expect(pts[pts.length - 1].value).toBeCloseTo((75 / 1500) * 100, 10);
    expect(pts[pts.length - 1].rawValue).toBeCloseTo(75, 10);
  });

  it('démarre au premier snapshot portant la +/- value et ignore les comptes qui n’en ont pas', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 1000 }), // ancien snapshot, sans gain
      snapshot({ accountId: 'a', date: '2024-01-08', value: 1100, gain: 100, cost: 1000 }),
      snapshot({ accountId: 'livret', date: '2024-01-01', value: 5000 }),
    ];
    const pts = buildLatentGainSeries(['a', 'livret'], snaps, 'MAX', today);
    expect(pts[0].date).toBe('2024-01-08');
    expect(pts.every((p) => p.value === 10)).toBe(true);
  });

  it('écarte un compte dont le dernier snapshot n’a plus de +/- value (tout vendu)', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 1100, gain: 100, cost: 1000 }),
      snapshot({ accountId: 'b', date: '2024-01-01', value: 1000, gain: 0, cost: 1000 }),
      snapshot({ accountId: 'a', date: '2024-01-06', value: 1100 }),
    ];
    const pts = buildLatentGainSeries(['a', 'b'], snaps, 'MAX', today);
    expect(pts.find((p) => p.date === '2024-01-05')?.value).toBeCloseTo(5, 10); // 100 / 2000
    expect(pts[pts.length - 1].value).toBe(0); // seul b reste
  });

  it('respecte la période et renvoie [] sans aucune donnée de +/- value', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2023-06-01', value: 1100, gain: 100, cost: 1000 }),
      snapshot({ accountId: 'a', date: '2024-01-09', value: 1200, gain: 200, cost: 1000 }),
    ];
    const pts = buildLatentGainSeries(['a'], snaps, '1S', today);
    expect(pts[0]).toEqual({ date: '2024-01-03', value: 10, rawValue: 100 });
    expect(buildLatentGainSeries(['a'], [snapshot({ accountId: 'a', date: '2024-01-01', value: 1 })], 'MAX', today)).toEqual([]);
    expect(buildLatentGainSeries(['a'], [snapshot({ accountId: 'a', date: '2024-02-01', value: 1, gain: 0, cost: 1 })], 'MAX', today)).toEqual([]);
  });
});

describe('performanceSeries', () => {
  const today = '2024-01-10';
  const values: SeriesPoint[] = [
    { date: '2024-01-01', value: 1000 },
    { date: today, value: 2000 },
  ];

  it('utilise la +/- value latente quand elle a au moins deux points', () => {
    const snaps = [
      snapshot({ accountId: 'a', date: '2024-01-01', value: 1000, gain: 0, cost: 1000 }),
      snapshot({ accountId: 'a', date: today, value: 2000, gain: 50, cost: 1950 }),
    ];
    const r = performanceSeries(['a'], snaps, values, 'MAX', today);
    expect(r.basis).toBe('latent');
    expect(r.points[r.points.length - 1].value).toBeCloseTo((50 / 1950) * 100, 10);
  });

  it('retombe sur l’évolution du solde sinon', () => {
    const snaps = [snapshot({ accountId: 'a', date: today, value: 2000, gain: 50, cost: 1950 })];
    const r = performanceSeries(['a'], snaps, values, 'MAX', today);
    expect(r.basis).toBe('balance');
    expect(r.points).toEqual(toPerformanceSeries(values));
  });
});
