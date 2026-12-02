/** Import du relevé Revolut (`src/lib/imports/revolut.ts`) : lecture du CSV, journal, PRU,
 *  liquidités, flux et, surtout, absence de doublon d'un import à l'autre. Les montants attendus
 *  sont recalculés à la main (taux « FX Rate » = unités de devise pour 1 €), pas recopiés. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyRevolutImport,
  buildRevolutAccount,
  cashEffect,
  cashEur,
  ledgerCashFlows,
  normalizeTimestamp,
  opFingerprint,
  parseCsv,
  parseNumber,
  parseRevolutCsv,
  previewMerge,
  replayLedger,
  revolutImportAccounts,
  revolutKind,
  RevolutCsvError,
} from '@/lib/imports/revolut';
import { todayKey } from '@/lib/format';
import { useStore } from '@/lib/store';
import { RATES } from './factories';

const S = () => useStore.getState();
const HEADER = 'Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate';
const csv = (...rows: string[]) => [HEADER, ...rows].join('\n');

const TOPUP = '2024-01-02T09:00:00.123456Z,,CASH TOP-UP,,,$1000,USD,1.10';
const BUY1 = '2024-01-03T14:30:00.500Z,AAPL,BUY - MARKET,2,$150,$300,USD,1.10';
const BUY2 = '2024-02-01T14:30:00.500Z,AAPL,BUY - MARKET,2,$170,$340,USD,1.08';
const SELL = '2024-03-01T14:30:00.500Z,AAPL,SELL - MARKET,1,$180,$180,USD,1.09';
const DIV = '2024-04-01T08:00:00.000Z,AAPL,DIVIDEND,,,$1.50,USD,1.07';
const FEE = '2024-05-01T08:00:00.000Z,,CUSTODY FEE,,,-$0.20,USD,1.07';
const BUY_EUR = '2024-06-01T08:00:00.000Z,MSFT,BUY - MARKET,"0,5",€360,€180,EUR,1';
const TOPUP_EUR = '2024-08-01T08:00:00.000Z,,CASH TOP-UP,,,€200,EUR,1';
const BUY3 = '2024-09-01T08:00:00.000Z,AAPL,BUY - MARKET,1,$200,$200,USD,1.10';

beforeEach(() => {
  S().resetAll();
  useStore.setState({ fxRates: RATES });
});

describe('lecture du fichier', () => {
  it('découpe un CSV avec guillemets, guillemets doublés, CRLF, BOM et lignes vides', () => {
    expect(parseCsv('﻿a,b\r\n"1,5","x ""y"""\r\n\r\n3,\n')).toEqual([
      ['a', 'b'],
      ['1,5', 'x "y"'],
      ['3', ''],
    ]);
    expect(parseCsv('a,b')).toEqual([['a', 'b']]);
  });

  it('lit les nombres et montants sous toutes les formes rencontrées', () => {
    expect(parseNumber('0,76672417')).toBe(0.76672417);
    expect(parseNumber('1.5')).toBe(1.5);
    expect(parseNumber('$52.07', true)).toBe(52.07);
    expect(parseNumber('-$30.93', true)).toBe(-30.93);
    expect(parseNumber('$-30.93', true)).toBe(-30.93);
    expect(parseNumber('€88.94', true)).toBe(88.94);
    expect(parseNumber('USD 3', true)).toBe(3);
    expect(parseNumber('$1,234.56', true)).toBe(1234.56);
    expect(parseNumber('$1,234', true)).toBe(1234);
    expect(parseNumber('1,234')).toBe(1.234); // une quantité : virgule décimale
    expect(parseNumber('1.234,56 €', true)).toBe(1234.56);
    expect(parseNumber('1 234,5')).toBe(1234.5);
    expect(parseNumber('1.234.567')).toBe(1234567);
    expect(parseNumber('(12.5)', true)).toBe(-12.5);
    expect(parseNumber('')).toBeUndefined();
    expect(parseNumber('$')).toBeUndefined();
    expect(parseNumber(undefined)).toBeUndefined();
  });

  it('normalise les horodatages à la milliseconde, en UTC', () => {
    expect(normalizeTimestamp('2019-12-02T08:23:08.459586Z')).toBe('2019-12-02T08:23:08.459Z');
    expect(normalizeTimestamp('2023-09-22T13:30:10.5Z')).toBe('2023-09-22T13:30:10.500Z');
    expect(normalizeTimestamp('2023-09-22 13:30:10')).toBe('2023-09-22T13:30:10.000Z');
    expect(normalizeTimestamp('2023-09-22T15:30:10.000+02:00')).toBe('2023-09-22T13:30:10.000Z');
    expect(normalizeTimestamp('2023-09-22T15:30:10+0200')).toBe('2023-09-22T13:30:10.000Z');
    expect(normalizeTimestamp('22/09/2023 13:30')).toBe('2023-09-22T13:30:00.000Z');
    expect(normalizeTimestamp('2023-09-22')).toBe('2023-09-22T00:00:00.000Z');
    expect(normalizeTimestamp('hier')).toBeUndefined();
  });

  it('reconnaît les types Revolut, y compris les migrations entre entités', () => {
    expect(revolutKind('BUY - MARKET')).toBe('buy');
    expect(revolutKind('sell  -  limit'.replace(/\s+/g, ' ').toUpperCase())).toBe('sell');
    expect(revolutKind('DIVIDEND TAX (CORRECTION)')).toBe('dividend_tax');
    expect(revolutKind('TRANSFER FROM REVOLUT TRADING LTD TO REVOLUT SECURITIES EUROPE UAB')).toBe('transfer');
    expect(revolutKind('STOCKS PROMOTION REWARD')).toBe('reward');
    expect(revolutKind('MYSTERY')).toBeUndefined();
  });

  it('lit un relevé : opérations triées, fenêtre, types inconnus ignorés et comptés', () => {
    const p = parseRevolutCsv(
      csv(SELL, BUY1, 'garbage,,,,,,,', '2024-07-01T00:00:00Z,XYZ,MYSTERY,1,,$5,USD,1.1', '2024-07-02T00:00:00Z,XYZ,MYSTERY,1,,$5,USD,1.1', '2024-07-03T00:00:00Z,,BUY - MARKET,,,$5,USD,1.1')
    );
    expect(p.rows).toBe(6);
    expect(p.ops.map((o) => [o.kind, o.ticker, o.quantity, o.amount, o.currency, o.fxRate])).toEqual([
      ['buy', 'AAPL', 2, 300, 'USD', 1.1],
      ['sell', 'AAPL', 1, 180, 'USD', 1.09],
    ]);
    // ± 1 s autour des opérations extrêmes, bornes à la seconde.
    expect(p.window).toEqual({ from: '2024-01-03T14:29:59.000Z', to: '2024-03-01T14:30:01.999Z' });
    expect(Object.fromEntries(p.skipped.map((s) => [s.type, s.count]))).toEqual({ '?': 1, MYSTERY: 2, 'BUY - MARKET': 1 });
  });

  it('accepte des colonnes dans un autre ordre, sans FX Rate ni prix', () => {
    const p = parseRevolutCsv('Type,Currency,Total Amount,Ticker,Date,Quantity\nDIVIDEND,EUR,€2,ASML,2024-01-01T00:00:00Z,');
    expect(p.ops).toEqual([expect.objectContaining({ kind: 'dividend', ticker: 'ASML', amount: 2, currency: 'EUR', fxRate: undefined, price: undefined })]);
  });

  it('refuse un fichier qui n’est pas un relevé Revolut, ou vide', () => {
    expect(() => parseRevolutCsv('Date,Montant\n2024-01-01,3')).toThrow(RevolutCsvError);
    expect(() => parseRevolutCsv('Date,Montant\n2024-01-01,3')).toThrow(/ticker, type, quantity, total amount, currency/);
    expect(() => parseRevolutCsv('')).toThrow(/vide/);
    expect(parseRevolutCsv(HEADER)).toMatchObject({ ops: [], window: undefined, rows: 0 });
  });

  it('reconnaît le relevé consolidé (multi-produits, en français) et indique le bon export', () => {
    // Structure du relevé consolidé exporté en français (valeurs fictives).
    const consolidated = [
      '"Comptes courants Récapitulatifs",,,,,,,,,,,,',
      ',,,,,,,,,,,,',
      '"Compte personnel (EUR)",,,,,,,,,,,,',
      '"Solde moyen T1 2026","100,00€","Solde d\'ouverture","50,00€",,,,,,,,,',
      '---------,,,,,,,,,,,,',
      '"Investment Services Récapitulatifs",,,,,,,,,,,,',
      '---------,,,,,,,,,,,,',
      '"Comptes courants Relevés de transactions",,,,,,,,,,,,',
      'Date,Description,Catégorie,"Argent entrant/sortant",Solde,"Impôt retenu","Autres taxes",Frais,,,,,',
      '"1 janv. 2026",Commerce,Commerçant,"-3,54€","96,46€","0,00€","0,00€","0,00€",,,,,',
      '---------,,,,,,,,,,,,',
      '"Investment Services Relevés de transactions",,,,,,,,,,,,',
      '---------,,,,,,,,,,,,',
    ].join('\n');
    expect(() => parseRevolutCsv(consolidated)).toThrow(/relevé consolidé.*Documents → Actions → Relevé de compte/);
    // Un CSV quelconque garde le message « colonnes manquantes ».
    expect(() => parseRevolutCsv('a,b\n---------,\n---------,\n1,2')).toThrow(/colonnes manquantes/);
  });

  it('numérote les lignes strictement identiques', () => {
    const p = parseRevolutCsv(csv(DIV, DIV, DIV));
    const base = opFingerprint(p.ops[0]);
    expect(p.ops.map((o) => o.externalId)).toEqual([base, `${base}#2`, `${base}#3`]);
  });

  it('donne la même empreinte à une ligne reformatée (décimales, précision de l’heure)', () => {
    const a = parseRevolutCsv(csv(BUY_EUR)).ops[0];
    const b = parseRevolutCsv(csv('2024-06-01T08:00:00.000123Z,MSFT,BUY - MARKET,0.50,€360.00,€180.00,EUR,1.0')).ops[0];
    expect(b.externalId).toBe(a.externalId);
  });
});

describe('journal : positions, PRU, liquidités, flux', () => {
  const ops = () => parseRevolutCsv(csv(TOPUP, BUY1, BUY2, SELL, DIV, FEE, BUY_EUR, TOPUP_EUR)).ops;

  it('calcule quantité et PRU (prix moyen pondéré, en € au taux de chaque achat)', () => {
    const { positions } = replayLedger(ops());
    const cost4 = 300 / 1.1 + 340 / 1.08; // 4 titres achetés
    expect(positions.map((p) => p.ticker)).toEqual(['AAPL', 'MSFT']);
    const [aapl, msft] = positions;
    expect(aapl.quantity).toBe(3);
    expect(aapl.costEur).toBeCloseTo((cost4 * 3) / 4, 6); // la vente ne change pas le PRU
    expect(aapl.costEur / aapl.quantity).toBeCloseTo(cost4 / 4, 6);
    expect(aapl.lastPriceEur).toBeCloseTo(180 / 1.09, 6);
    expect(msft).toMatchObject({ quantity: 0.5, costEur: 180, lastPriceEur: 360 });
  });

  it('recalcule les liquidités par devise, signe déduit du type', () => {
    const { cash, lastFx, warnings } = replayLedger(ops());
    expect(cash.USD).toBeCloseTo(1000 - 300 - 340 + 180 + 1.5 - 0.2, 6);
    expect(cash.EUR).toBeCloseTo(-180 + 200, 6);
    expect(lastFx).toEqual({ USD: 1.07, EUR: 1 });
    expect(warnings).toEqual([]);
    expect(cashEur({ cash, lastFx }, RATES)).toBeCloseTo(541.3 * RATES.USD + 20, 6);
    // Devise non gérée par l'app : dernier taux du relevé.
    expect(cashEur({ cash: { GBP: 85 }, lastFx: { GBP: 0.85 } }, RATES)).toBeCloseTo(100, 6);
    expect(cashEur({ cash: { GBP: 85 }, lastFx: {} }, RATES)).toBe(0);
  });

  it('ramène à 0 des liquidités négatives et le signale (relevé incomplet)', () => {
    const r = replayLedger(parseRevolutCsv(csv(BUY_EUR)).ops);
    expect(r.cash.EUR).toBe(0);
    expect(r.warnings).toEqual([expect.stringMatching(/EUR.*-180\.00/)]);
  });

  it('signale une vente de titres jamais achetés et ferme les positions soldées', () => {
    const r = replayLedger(
      parseRevolutCsv(csv(BUY1, '2024-01-10T00:00:00Z,AAPL,SELL - MARKET,2,$160,$320,USD,1.1', '2024-01-11T00:00:00Z,TSLA,SELL - MARKET,1,$200,$200,USD,1.1')).ops
    );
    expect(r.positions).toEqual([]);
    expect(r.warnings).toEqual([expect.stringMatching(/TSLA/)]);
  });

  it('ajoute les titres d’un split à coût constant, ignore les migrations', () => {
    const r = replayLedger(
      parseRevolutCsv(
        csv(
          '2022-01-01T00:00:00Z,TSLA,BUY - MARKET,0.08215962,$1000,$82.16,USD,1.0',
          '2022-08-25T08:27:46.419568Z,TSLA,STOCK SPLIT,0.16431924,,$0,USD,0.0947',
          '2023-09-09T09:21:25.730802Z,TSLA,TRANSFER FROM REVOLUT TRADING LTD TO REVOLUT SECURITIES EUROPE UAB,0.24647886,,$0,USD,0.0902'
        )
      ).ops
    );
    expect(r.positions).toHaveLength(1);
    expect(r.positions[0].quantity).toBeCloseTo(0.24647886, 8);
    expect(r.positions[0].costEur).toBeCloseTo(82.16, 6);
  });

  it('applique les effets espèces de chaque type', () => {
    const e = (kind: Parameters<typeof cashEffect>[0]['kind'], amount: number) => cashEffect({ kind, amount });
    expect([e('buy', 10), e('sell', -10), e('dividend', -1), e('deposit', 5), e('withdrawal', -5), e('fee', 1), e('reward', 3)]).toEqual([-10, 10, 1, 5, -5, -1, 3]);
    expect([e('dividend_tax', -0.3), e('dividend_tax', 0.3), e('split', 9), e('transfer', -0.01)]).toEqual([-0.3, 0.3, 0, 0]);
  });

  it('produit versements, retraits et dividendes en € au taux de la ligne', () => {
    const flows = ledgerCashFlows(
      parseRevolutCsv(csv(TOPUP, DIV, '2024-05-02T10:00:00Z,,CASH WITHDRAWAL,,,-$110,USD,1.1', '2024-05-03T10:00:00Z,,CASH TOP-UP,,,$0,USD,1.1')).ops
    );
    expect(flows.map((f) => [f.kind, f.amountEur, f.label])).toEqual([
      ['deposit', Math.round((1000 / 1.1) * 100) / 100, undefined],
      ['dividend', Math.round((1.5 / 1.07) * 100) / 100, 'AAPL'],
      ['withdrawal', 100, undefined],
    ]);
    expect(flows[0].date).toBe(todayKey(new Date('2024-01-02T09:00:00.123Z')));
    // Sans FX Rate : taux de l'app.
    expect(ledgerCashFlows([{ externalId: 'x', timestamp: '2024-01-01T00:00:00.000Z', kind: 'deposit', amount: 10, currency: 'USD' }], RATES)[0].amountEur).toBe(8);
    expect(ledgerCashFlows([{ externalId: 'x', timestamp: '2024-01-01T00:00:00.000Z', kind: 'deposit', amount: 10, currency: 'XXX' }])[0].amountEur).toBe(10);
  });

  it('construit un compte connecteur (lignes Yahoo, PRU, liquidités, fenêtre des flux)', () => {
    const { account, warnings } = buildRevolutAccount(ops(), RATES, { externalId: 'revolut-csv-1', name: 'Revolut', type: 'cto' });
    expect(warnings).toEqual([]);
    expect(account).toMatchObject({ externalId: 'revolut-csv-1', institution: 'Revolut', type: 'cto', cashFlowsSince: todayKey(new Date('2024-01-02T09:00:00.123Z')) });
    expect(account.cashBalanceEur).toBeCloseTo(541.3 * RATES.USD + 20, 2);
    expect(account.holdings[0]).toMatchObject({ name: 'AAPL', symbol: 'AAPL', sourceKey: 'revolut:AAPL', priceSource: 'yahoo', priceIsEstimate: true, quantity: 3 });
    expect(account.holdings[0].buyPriceEur).toBeCloseTo((300 / 1.1 + 340 / 1.08) / 4, 6);
    expect(account.cashFlows?.map((f) => f.kind)).toEqual(['deposit', 'dividend', 'deposit']);
    expect(buildRevolutAccount([], RATES, { externalId: 'e', name: 'n', type: 'pea' }).account).toMatchObject({ holdings: [], cashFlowsSince: undefined, cashBalanceEur: 0 });
  });
});

describe('ré-import sans doublon', () => {
  const importCsv = (text: string, target: Parameters<typeof applyRevolutImport>[1]) => applyRevolutImport(parseRevolutCsv(text), target);
  const opsOf = (accountId: string) => S().investmentOps.filter((o) => o.accountId === accountId);
  const linesOf = (accountId: string) => S().holdings.filter((h) => h.accountId === accountId);
  const flowsOf = (accountId: string) => S().cashFlows.filter((f) => f.accountId === accountId);
  const NEW = { newAccount: { name: 'Revolut', type: 'cto' as const } };

  it('crée la connexion d’import et le compte à la première importation', () => {
    const { accountId } = importCsv(csv(TOPUP, BUY1), NEW);
    expect(S().connections).toEqual([expect.objectContaining({ provider: 'revolut', label: 'Revolut' })]);
    const acc = S().accounts.find((a) => a.id === accountId)!;
    expect(acc).toMatchObject({ name: 'Revolut', type: 'cto', institution: 'Revolut', connectionId: S().connections[0].id });
    expect(acc.externalId).toMatch(/^revolut-csv-/);
    expect(revolutImportAccounts().map((a) => a.id)).toEqual([accountId]);
    expect(linesOf(accountId).map((h) => [h.name, h.quantity])).toEqual([['AAPL', 2]]);
    expect(S().snapshots).toHaveLength(1);
  });

  it('le même fichier deux fois donne exactement le même état', () => {
    const text = csv(TOPUP, BUY1, BUY2, SELL, DIV, DIV, FEE);
    const { accountId } = importCsv(text, NEW);
    const ops1 = opsOf(accountId).map((o) => o.externalId).sort();
    const lines1 = linesOf(accountId).map(({ id, quantity, buyPrice }) => ({ id, quantity, buyPrice }));
    const flows1 = flowsOf(accountId).map((f) => [f.externalId, f.amount]);
    importCsv(text, { accountId });
    expect(opsOf(accountId).map((o) => o.externalId).sort()).toEqual(ops1);
    expect(opsOf(accountId)).toHaveLength(7);
    expect(linesOf(accountId).map(({ id, quantity, buyPrice }) => ({ id, quantity, buyPrice }))).toEqual(lines1);
    expect(flowsOf(accountId).map((f) => [f.externalId, f.amount])).toEqual(flows1);
  });

  it('deux fichiers qui se chevauchent : union, chevauchement compté une fois', () => {
    const { accountId } = importCsv(csv(TOPUP, BUY1, BUY2, SELL), NEW);
    // Second export reformaté (heure en µs, montants « $180.00 », CRLF) + nouvelles opérations.
    importCsv([HEADER, '2024-03-01T14:30:00.500999Z,AAPL,SELL - MARKET,1.0,$180.00,$180.00,USD,1.09', DIV, BUY3].join('\r\n'), { accountId });
    expect(opsOf(accountId).map((o) => o.sourceType)).toEqual(['CASH TOP-UP', 'BUY - MARKET', 'BUY - MARKET', 'SELL - MARKET', 'DIVIDEND', 'BUY - MARKET']);
    const [aapl] = linesOf(accountId);
    expect(aapl.quantity).toBe(4);
    expect(aapl.buyPrice).toBeCloseTo(((300 / 1.1 + 340 / 1.08) * 3) / 4 / 4 + 200 / 1.1 / 4, 6);
    expect(flowsOf(accountId).map((f) => f.kind)).toEqual(['deposit', 'dividend']);
  });

  it('un relevé « depuis le début » remplace tout ; une ligne disparue chez Revolut est retirée', () => {
    const { accountId } = importCsv(csv(TOPUP, BUY1, BUY2, SELL), NEW);
    importCsv(csv(TOPUP, BUY1, SELL), { accountId }); // BUY2 annulé
    expect(opsOf(accountId).map((o) => o.timestamp.slice(0, 10))).toEqual(['2024-01-02', '2024-01-03', '2024-03-01']);
    expect(linesOf(accountId)[0].quantity).toBe(1);
  });

  it('un vieux relevé partiel ne réécrit que sa propre période', () => {
    const { accountId } = importCsv(csv(TOPUP, BUY1, BUY2, SELL, DIV, BUY3), NEW);
    importCsv(csv(BUY2), { accountId });
    expect(opsOf(accountId)).toHaveLength(6);
    expect(linesOf(accountId)[0].quantity).toBe(4);
  });

  it('même si Revolut change la forme des lignes, la fenêtre évite tout doublon', () => {
    const { accountId } = importCsv(csv(BUY1, SELL), NEW);
    // Mêmes opérations, mais Revolut a arrondi les heures à la seconde (vers le bas puis vers le
    // haut) : empreintes différentes, lignes de bord décalées.
    importCsv(csv('2024-01-03T14:30:00Z,AAPL,BUY - MARKET,2,$150,$300,USD,1.10', '2024-03-01T14:30:01Z,AAPL,SELL - MARKET,1,$180,$180,USD,1.09'), { accountId });
    expect(opsOf(accountId)).toHaveLength(2);
    expect(linesOf(accountId)[0].quantity).toBe(1);
  });

  it('les lignes en double strictement identiques sont gardées, une seule fois chacune', () => {
    const { accountId } = importCsv(csv(DIV, DIV), NEW);
    importCsv(csv(DIV, DIV, FEE), { accountId });
    expect(opsOf(accountId).filter((o) => o.kind === 'dividend')).toHaveLength(2);
    expect(flowsOf(accountId)).toHaveLength(2);
  });

  it('garde les flux saisis à la main et les comptes séparés', () => {
    const a = importCsv(csv(TOPUP), NEW).accountId;
    const b = importCsv(csv(TOPUP), { newAccount: { name: 'Revolut PEA', type: 'pea' } }).accountId;
    expect(a).not.toBe(b);
    expect(S().connections).toHaveLength(1);
    S().mergeCashFlows(a, [{ date: '2024-01-05', kind: 'deposit', amount: 50 }]);
    importCsv(csv(TOPUP), { accountId: a });
    expect(flowsOf(a)).toHaveLength(2);
    expect(opsOf(b)).toHaveLength(1);
  });

  it('aperçu : nouvelles, déjà importées, retirées', () => {
    const { accountId } = importCsv(csv(TOPUP, BUY1, BUY2, SELL), NEW);
    const next = parseRevolutCsv(csv(BUY1, SELL, DIV));
    expect(previewMerge(opsOf(accountId), next)).toEqual({ added: 1, unchanged: 2, removed: 1 });
    expect(previewMerge(opsOf(accountId), { ops: [], window: undefined })).toEqual({ added: 0, unchanged: 0, removed: 0 });
  });

  it('refuse un fichier sans opération ou un compte cible inconnu', () => {
    expect(() => importCsv(HEADER, NEW)).toThrow(/Aucune opération/);
    expect(() => importCsv(csv(TOPUP), { accountId: 'nope' })).toThrow(/introuvable/);
  });

  it('supprimer le compte supprime son journal', () => {
    const { accountId } = importCsv(csv(TOPUP, BUY1), NEW);
    S().deleteAccount(accountId);
    expect(S().investmentOps).toEqual([]);
  });
});
