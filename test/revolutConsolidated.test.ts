/** Relevé consolidé Revolut (`src/lib/imports/revolutConsolidated.ts`) : structure reprise d'un
 *  export réel en français, valeurs fictives. */
import { beforeEach, describe, expect, it } from 'vitest';
import { RevolutCsvError, parseCsv } from '@/lib/imports/revolut';
import {
  applyRevolutConsolidated,
  consolidatedWarnings,
  defaultSelection,
  existingConsolidatedAccount,
  parseRevolutConsolidated,
  parseRevolutFile,
  parseStatementDate,
} from '@/lib/imports/revolutConsolidated';
import { useStore } from '@/lib/store';
import { RATES } from './factories';

const S = () => useStore.getState();
const SEP = '---------,,,,,,,,,,,,';
const BLANK = ',,,,,,,,,,,,';

function statement(opts: { eurRows?: string[]; eurClosing?: string; fundRows?: string[]; investment?: string[]; extraProduct?: boolean } = {}) {
  const eurRows = opts.eurRows ?? [
    '"1 janv. 2026","Commerce A",Commerçant,"-3,54€","970,53€","0,00€","0,00€","0,00€",,,,,',
    '"1 janv. 2026","Commerce B",Commerçant,"-12,66€","957,87€","0,00€","0,00€","0,00€",,,,,',
    '"3 févr. 2026","Virement",Rechargez,"1 000,00€","1 957,87€","0,00€","0,00€","0,00€",,,,,',
  ];
  return [
    '"Comptes courants Récapitulatifs",,,,,,,,,,,,', BLANK,
    '"Compte personnel (EUR)",,,,,,,,,,,,', BLANK,
    '"Informations du compte courant",,,,,,,,,,,,',
    '"Numéro de compte (IBAN)","FR76XXXX","Date d\'ouverture","2 janv. 2025",,,,,,,,,',
    '"Valeur des dépôts",,,,,,,,,,,,',
    `"Solde moyen T1 2026","566,90€","Solde d'ouverture","974,07€",,,,,,,,,`,
    `"Solde moyen T2 2026","545,47€","Solde de clôture","${opts.eurClosing ?? '1 957,87€'}",,,,,,,,,`,
    `"Solde moyen T3 2026","412,95€","Solde maximum","4 914,73€",,,,,,,,,`,
    BLANK, SEP, BLANK,
    '"Compte personnel (CHF)",,,,,,,,,,,,', BLANK,
    '"Solde moyen T1 2026","919,00€","848,35 CHF","Solde d\'ouverture","6,02€","5,61 CHF",,,,,,,',
    '"Solde moyen T2 2026","815,90€","751,66 CHF","Solde de clôture","102,85€","95,61 CHF",,,,,,,',
    BLANK, SEP, BLANK,
    '"Compte personnel (GBP)",,,,,,,,,,,,', BLANK,
    '"Solde moyen T2 2026","0,00€","0,00£","Solde de clôture","0,00€","0,00£",,,,,,,',
    BLANK, SEP, BLANK,
    '"Compte joint (EUR)",,,,,,,,,,,,', BLANK,
    '"Solde moyen T2 2026","0,00€","Solde de clôture","34,89€",,,,,,,,,',
    '"Titulaires du compte joint",,,,,,,,,,,,',
    'Co-titulaire,"A",Co-titulaire,"B",,,,,,,,,',
    'Responsabilité,"50 %",Responsabilité,"50 %",,,,,,,,,',
    BLANK, SEP, BLANK, SEP, BLANK,
    '"Fonds monétaires flexibles Récapitulatifs",,,,,,,,,,,,', BLANK,
    '"Fonds monétaires flexibles  (EUR)",,,,,,,,,,,,', BLANK,
    '"Rendement brut","9,73€","Frais de service","1,49€",,,,,,,,,',
    '"Code ISIN du titre",IE000AZVL3K0,,,,,,,,,,,',
    '"Solde moyen T2 2026","931,57€","Solde de clôture","0,24€",,,,,,,,,',
    BLANK, SEP, BLANK, SEP, BLANK,
    ...(opts.extraProduct ? ['"Crypto Récapitulatifs",,,,,,,,,,,,', '"Crypto (EUR)",,,,,,,,,,,,', SEP] : []),
    '"Investment Services Récapitulatifs",,,,,,,,,,,,', BLANK, SEP, BLANK,
    '"Comptes courants Relevés de transactions",,,,,,,,,,,,', BLANK,
    '"Compte personnel (EUR)",,,,,,,,,,,,', BLANK,
    '"Relevé des transactions",,,,,,,,,,,,',
    'Date,Description,Catégorie,"Argent entrant/sortant",Solde,"Impôt retenu","Autres taxes",Frais,,,,,',
    ...eurRows,
    'Total,,,"-551,91€",,"0,00€","0,00€","383,17€",,,,,',
    BLANK, SEP, BLANK,
    '"Compte personnel (CHF)",,,,,,,,,,,,', BLANK,
    '"Relevé des transactions",,,,,,,,,,,,',
    'Date,Description,Catégorie,"Argent entrant/sortant","Argent entrant/sortant",Solde,Solde,"Impôt retenu","Impôt retenu","Autres taxes","Autres taxes",Frais,Frais',
    '"2 janv. 2026",Remboursement,Remboursement,"96,82€","90,00 CHF","102,85€","95,61 CHF","0,00€","0,00 CHF","0,00€","0,00 CHF","0,00€","0,00 CHF"',
    'Total,,,"144,96€","115,44 CHF",,,"0,00€","0,00 CHF","0,00€","0,00 CHF","0,00€","0,00 CHF"',
    BLANK, SEP, BLANK, SEP, BLANK,
    '"Fonds monétaires flexibles Relevés de transactions",,,,,,,,,,,,', BLANK,
    '"Fonds monétaires flexibles  (EUR)",,,,,,,,,,,,', BLANK,
    '"Transaction statement (only returns)",,,,,,,,,,,,',
    'Date,Description,"Rendement net","Impôt retenu","Autres taxes","Frais de service","Rendement net distribué et retiré",,,,,,',
    ...(opts.fundRows ?? [
      '"27 janv. 2026","Interest earned - Fonds monétaires flexibles","0,05€","0,00€","0,00€","0,01€","0,04€",,,,,,',
      '"28 janv. 2026","Interest earned - Fonds monétaires flexibles","0,06€","0,00€","0,00€","0,01€","0,05€",,,,,,',
    ]),
    'Total,,"9,73€","0,00€","0,00€","1,49€","8,24€",,,,,,',
    BLANK, SEP, BLANK, SEP, BLANK,
    '"Investment Services Relevés de transactions",,,,,,,,,,,,', BLANK,
    ...(opts.investment ?? []),
    SEP, BLANK, 'Glossaire,,,,,,,,,,,,', 'Retours,,,,,,,,,,,,', SEP,
  ].join('\n');
}

const parse = (text = statement()) => parseRevolutConsolidated(parseCsv(text));
const byTitle = (p: ReturnType<typeof parse>, title: string) => p.accounts.find((a) => a.title === title)!;

beforeEach(() => {
  S().resetAll();
  useStore.setState({ fxRates: RATES });
});

describe('dates des relevés', () => {
  it('lit les dates françaises, anglaises et numériques', () => {
    expect(parseStatementDate('1 janv. 2026')).toBe('2026-01-01');
    expect(parseStatementDate('15 févr. 2025')).toBe('2025-02-15');
    expect(parseStatementDate('13 août 2026')).toBe('2026-08-13');
    expect(parseStatementDate('24 sept. 2026')).toBe('2026-09-24');
    expect(parseStatementDate('3 déc. 2026')).toBe('2026-12-03');
    expect(parseStatementDate('Jan 5, 2026')).toBe('2026-01-05');
    expect(parseStatementDate('5 Mär 2026')).toBe('2026-03-05');
    expect(parseStatementDate('2026-01-05 10:00')).toBe('2026-01-05');
    expect(parseStatementDate('05/01/2026')).toBe('2026-01-05');
    expect(parseStatementDate('Total')).toBeUndefined();
    expect(parseStatementDate('1 brumaire 2026')).toBeUndefined();
    expect(parseStatementDate(undefined)).toBeUndefined();
  });
});

describe('lecture du relevé consolidé', () => {
  it('trouve chaque compte avec son produit, son type et son solde de clôture', () => {
    const p = parse();
    expect(p.accounts.map((a) => [a.title, a.product, a.type, a.currency])).toEqual([
      ['Compte personnel (EUR)', 'current', 'courant', 'EUR'],
      ['Compte personnel (CHF)', 'current', 'courant', 'CHF'],
      ['Compte personnel (GBP)', 'current', 'courant', 'GBP'],
      ['Compte joint (EUR)', 'current', 'courant', 'EUR'],
      ['Fonds monétaires flexibles (EUR)', 'mmf', 'livret', 'EUR'],
    ]);
    expect(byTitle(p, 'Compte personnel (EUR)')).toMatchObject({ closingEur: 1957.87, closingNative: 1957.87 });
    expect(byTitle(p, 'Compte personnel (CHF)')).toMatchObject({ closingEur: 102.85, closingNative: 95.61 });
    expect(byTitle(p, 'Compte joint (EUR)')).toMatchObject({ closingEur: 34.89, ownershipPct: 50 });
    expect(byTitle(p, 'Fonds monétaires flexibles (EUR)')).toMatchObject({ closingEur: 0.24, isin: 'IE000AZVL3K0' });
    expect(p.endDate).toBe('2026-02-03');
  });

  it('garde le dernier solde de chaque jour, en € (colonne € des comptes en devise)', () => {
    const p = parse();
    expect(byTitle(p, 'Compte personnel (EUR)').history).toEqual([
      { date: '2026-01-01', balanceEur: 957.87 },
      { date: '2026-02-03', balanceEur: 1957.87 },
    ]);
    expect(byTitle(p, 'Compte personnel (CHF)').history).toEqual([{ date: '2026-01-02', balanceEur: 102.85 }]);
    expect(byTitle(p, 'Compte personnel (EUR)').transactionCount).toBe(3);
  });

  it('lit les intérêts nets versés par le fonds monétaire', () => {
    const fund = byTitle(parse(), 'Fonds monétaires flexibles (EUR)');
    expect(fund.interest.map((i) => [i.date, i.amountEur])).toEqual([
      ['2026-01-27', 0.04],
      ['2026-01-28', 0.05],
    ]);
    // Deux versements identiques le même jour : numérotés.
    const twice = byTitle(
      parse(statement({ fundRows: Array(2).fill('"27 janv. 2026",Intérêts,"0,05€","0,00€","0,00€","0,01€","0,04€",,,,,,') })),
      'Fonds monétaires flexibles (EUR)'
    );
    expect(twice.interest.map((i) => i.externalId)).toEqual([twice.interest[0].externalId.split('#')[0], `${twice.interest[0].externalId}#2`]);
  });

  it('signale les produits non pris en charge et les opérations sur actions non importées', () => {
    const p = parse(statement({ extraProduct: true, investment: ['"4 févr. 2026",AAPL,Achat,"10,00€",,,,,,,,,'] }));
    expect(p.skippedProducts).toEqual(['Crypto']);
    expect(p.investmentRows).toBe(1);
    expect(consolidatedWarnings(p)).toEqual([expect.stringMatching(/Crypto/), expect.stringMatching(/1 opérations « Investment Services »/)]);
    expect(consolidatedWarnings(parse())).toEqual([]);
  });

  it('coche par défaut les comptes utiles, sans les comptes courants déjà suivis par la banque', () => {
    const p = parse();
    const titles = (keys: string[]) => p.accounts.filter((a) => keys.includes(a.key)).map((a) => a.title);
    expect(titles(defaultSelection(p, false))).toEqual([
      'Compte personnel (EUR)',
      'Compte personnel (CHF)',
      'Compte joint (EUR)',
      'Fonds monétaires flexibles (EUR)',
    ]);
    expect(titles(defaultSelection(p, true))).toEqual(['Fonds monétaires flexibles (EUR)']);
  });

  it('reconnaît le type de fichier', () => {
    expect(parseRevolutFile(statement()).kind).toBe('consolidated');
    expect(parseRevolutFile('Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate\n').kind).toBe('stocks');
    expect(() => parseRevolutFile('a,b\n1,2')).toThrow(RevolutCsvError);
  });
});

describe('import sans doublon', () => {
  const all = (p: ReturnType<typeof parse>) => p.accounts.map((a) => a.key);
  const snapsOf = (id: string) => S().snapshots.filter((s) => s.accountId === id).map((s) => [s.date, s.value]).sort();

  it('crée les comptes choisis : devise, solde, quote-part, historique, intérêts', () => {
    const p = parse();
    const { accountIds } = applyRevolutConsolidated(p, all(p).filter((k) => !k.includes('gbp')));
    expect(accountIds).toHaveLength(4);
    expect(S().connections).toEqual([expect.objectContaining({ provider: 'revolut' })]);
    const [eur, chf, joint, fund] = accountIds.map((id) => S().accounts.find((a) => a.id === id)!);
    expect(eur).toMatchObject({ name: 'Compte personnel (EUR)', type: 'courant', institution: 'Revolut', currency: 'EUR', cashBalance: 1957.87, importedThrough: '2026-02-03' });
    expect(chf).toMatchObject({ currency: 'CHF', cashBalance: 95.61 });
    expect(joint).toMatchObject({ ownershipPct: 50, cashBalance: 34.89 });
    expect(fund).toMatchObject({ type: 'livret', cashBalance: 0.24 });
    expect(snapsOf(eur.id)).toEqual([['2026-01-01', 957.87], ['2026-02-03', 1957.87]]);
    // Compte sans opération : solde de clôture au dernier jour du relevé.
    expect(snapsOf(joint.id)).toEqual([['2026-02-03', 34.89]]);
    expect(S().cashFlows.filter((f) => f.accountId === fund.id).map((f) => [f.kind, f.date, f.amount, f.isin])).toEqual([
      ['interest', '2026-01-27', 0.04, 'IE000AZVL3K0'],
      ['interest', '2026-01-28', 0.05, 'IE000AZVL3K0'],
    ]);
    // Un compte en devise non gérée par l'app est tenu en euros.
    const { accountIds: [gbp] } = applyRevolutConsolidated(p, all(p).filter((k) => k.includes('gbp')));
    expect(S().accounts.find((a) => a.id === gbp)).toMatchObject({ currency: 'EUR', cashBalance: 0 });
  });

  it('ré-importer le même relevé ne crée ni compte, ni snapshot, ni flux en double', () => {
    const p = parse();
    applyRevolutConsolidated(p, all(p));
    const before = { accounts: S().accounts.length, snapshots: S().snapshots.length, flows: S().cashFlows.length };
    applyRevolutConsolidated(parse(), all(p));
    expect({ accounts: S().accounts.length, snapshots: S().snapshots.length, flows: S().cashFlows.length }).toEqual(before);
    expect(existingConsolidatedAccount(p.accounts[0])).toBeDefined();
  });

  it('garde les choix de l’utilisateur (nom, type, quote-part) au ré-import', () => {
    const p = parse();
    const { accountIds: [id] } = applyRevolutConsolidated(p, [p.accounts[0].key]);
    S().upsertAccount({ ...S().accounts.find((a) => a.id === id)!, name: 'Courant Revolut', type: 'livret', ownershipPct: 80 });
    applyRevolutConsolidated(parse(), [p.accounts[0].key]);
    expect(S().accounts.find((a) => a.id === id)).toMatchObject({ name: 'Courant Revolut', type: 'livret', ownershipPct: 80 });
  });

  it('un relevé plus ancien complète l’historique sans remplacer le solde actuel', () => {
    const p = parse();
    const { accountIds: [id] } = applyRevolutConsolidated(p, [p.accounts[0].key]);
    const older = parse(statement({ eurRows: ['"5 déc. 2025",Achat,Commerçant,"-10,00€","500,00€","0,00€","0,00€","0,00€",,,,,'], eurClosing: '500,00€' }));
    applyRevolutConsolidated(older, [older.accounts[0].key]);
    expect(S().accounts.find((a) => a.id === id)).toMatchObject({ cashBalance: 1957.87, importedThrough: '2026-02-03' });
    expect(snapsOf(id)).toEqual([['2025-12-05', 500], ['2026-01-01', 957.87], ['2026-02-03', 1957.87]]);
  });

  it('un intérêt corrigé chez Revolut remplace l’ancien sur la période du relevé, et seulement elle', () => {
    const p = parse();
    const fundKey = p.accounts.find((a) => a.product === 'mmf')!.key;
    const { accountIds: [fund] } = applyRevolutConsolidated(p, [fundKey]);
    S().mergeCashFlows(fund, [{ date: '2026-06-01', kind: 'interest', amount: 1, externalId: 'plus-tard' }]);
    const corrected = parse(statement({ fundRows: ['"27 janv. 2026",Intérêts,"0,07€","0,00€","0,00€","0,01€","0,06€",,,,,,', '"28 janv. 2026",Intérêts,"0,06€","0,00€","0,00€","0,01€","0,05€",,,,,,'] }));
    applyRevolutConsolidated(corrected, [fundKey]);
    expect(S().cashFlows.filter((f) => f.accountId === fund).map((f) => [f.date, f.amount]).sort()).toEqual([
      ['2026-01-27', 0.06],
      ['2026-01-28', 0.05],
      ['2026-06-01', 1],
    ]);
  });
});
