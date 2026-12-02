/**
 * Import du « relevé consolidé » Revolut (tous produits, exporté dans la langue de l'app).
 *
 * Le fichier est une suite de sections séparées par des lignes `---------` :
 *  - « <Produit> Récapitulatifs » : un bloc par compte (« Compte personnel (EUR) », « Pro (EUR) »,
 *    « Fonds monétaires flexibles (EUR) »…) avec le solde de clôture (en € puis dans la devise du
 *    compte), la quote-part d'un compte joint (« Responsabilité ») et l'ISIN d'un fonds ;
 *  - « <Produit> Relevés de transactions » : un tableau par compte (Date, …, Solde) ou, pour le
 *    fonds monétaire, ses rendements (« Rendement net distribué et retiré »).
 *
 * On en tire, par compte : le solde de clôture, l'historique des soldes de fin de journée (en €,
 * aux taux du jour) et les intérêts versés par le fonds. La section « Investment Services » ne
 * contient pas le détail des opérations sur actions : il faut le relevé du compte Actions
 * (`revolut.ts`).
 *
 * Libellés : le français est vérifié sur un export réel ; les équivalents anglais sont repris du
 * fichier lui-même quand il en contient (« Investment Services », « Transaction statement »), les
 * autres sont non vérifiés.
 *
 * Pas de doublon au ré-import : comptes retrouvés par `externalId` (produit + intitulé), un snapshot
 * par jour (le relevé réécrit les jours qu'il couvre), intérêts fusionnés sur la fenêtre du tableau
 * (`mergeCashFlows` avec `since` / `until`), solde courant mis à jour seulement par un relevé au
 * moins aussi récent que le dernier importé (`Account.importedThrough`).
 */
import { todayKey, uid } from '../format';
import i18next from '../i18n';
import { useStore } from '../store';
import { CURRENCIES, type Account, type AccountType, type Currency } from '../types';
import { isConsolidatedStatement, parseCsv, parseNumber, parseRevolutCsv, type RevolutCsvParse } from './revolut';

export type ConsolidatedProduct = 'current' | 'mmf';

export interface ConsolidatedAccount {
  /** Clé stable : produit + intitulé normalisé (sert d'identifiant au ré-import). */
  key: string;
  product: ConsolidatedProduct;
  /** Intitulé Revolut, ex. « Compte personnel (EUR) ». */
  title: string;
  /** Devise de l'intitulé (code ISO, pas forcément gérée par l'app : EGP, GBP…). */
  currency: string;
  type: AccountType;
  closingEur?: number;
  /** Solde de clôture dans la devise du compte (= `closingEur` pour un compte en euros). */
  closingNative?: number;
  /** Quote-part d'un compte joint (« Responsabilité » du premier titulaire), en %. */
  ownershipPct?: number;
  isin?: string;
  /** Solde de fin de journée en €, un point par jour. */
  history: { date: string; balanceEur: number }[];
  /** Intérêts nets versés (fonds monétaire). */
  interest: { externalId: string; date: string; amountEur: number; label?: string }[];
  /** Nombre de lignes du tableau de transactions. */
  transactionCount: number;
}

export interface ConsolidatedParse {
  accounts: ConsolidatedAccount[];
  /** Dernier jour d'opération trouvé dans le fichier (proxy de la fin de période). */
  endDate?: string;
  /** Produits non pris en charge (crypto, épargne…) : signalés, jamais devinés. */
  skippedProducts: string[];
  /** Lignes datées dans la section « Investment Services » (non importées). */
  investmentRows: number;
}

const SUMMARY_SUFFIX = /\s+(récapitulatifs|summar(?:y|ies))$/i;
const STATEMENT_SUFFIX = /\s+(relevés de transactions|transaction statements?)$/i;
const PRODUCTS: { re: RegExp; product: ConsolidatedProduct | 'investment' }[] = [
  { re: /^(comptes courants|current accounts)$/i, product: 'current' },
  { re: /^(fonds monétaires flexibles|flexible (cash )?funds?)$/i, product: 'mmf' },
  { re: /^investment services$/i, product: 'investment' },
];
const ACCOUNT_TYPES: Record<ConsolidatedProduct, AccountType> = { current: 'courant', mmf: 'livret' };
const CLOSING = ['solde de clôture', 'closing balance'];
const RESPONSIBILITY = ['responsabilité', 'responsibility'];
const ISIN = ['code isin du titre', 'isin'];
const BALANCE = ['solde', 'balance'];

const MONTHS: Record<string, number> = {
  // français
  janv: 1, janvier: 1, févr: 2, fevr: 2, février: 2, fevrier: 2, mars: 3, avr: 4, avril: 4, mai: 5,
  juin: 6, juil: 7, juillet: 7, août: 8, aout: 8, sept: 9, septembre: 9, oct: 10, octobre: 10,
  nov: 11, novembre: 11, déc: 12, dec: 12, décembre: 12, decembre: 12,
  // anglais / allemand
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, mär: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, september: 9, october: 10, okt: 10,
  november: 11, december: 12, dez: 12,
};

const norm = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const lower = (s: string | undefined) => norm(s).toLowerCase();

/** « 1 janv. 2026 », « 13 août 2026 », « Jan 5, 2026 », « 2026-01-05 », « 05/01/2026 » → YYYY-MM-DD. */
export function parseStatementDate(raw: string | undefined): string | undefined {
  const s = lower(raw).replace(/\./g, '');
  const pad = (n: number) => String(n).padStart(2, '0');
  const build = (y: number, m: number | undefined, d: number) =>
    m && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : undefined;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return build(Number(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{1,2}) ([\p{L}]+) (\d{4})$/u);
  if (m) return build(Number(m[3]), MONTHS[m[2]], Number(m[1]));
  m = s.match(/^([\p{L}]+) (\d{1,2}),? (\d{4})$/u);
  if (m) return build(Number(m[3]), MONTHS[m[1]], Number(m[2]));
  return undefined;
}

/** Montants qui suivent un libellé dans une ligne (s'arrête au libellé suivant). */
function valuesAfter(row: string[], labels: string[]): string[] | undefined {
  const i = row.findIndex((c) => labels.includes(lower(c)));
  if (i < 0) return undefined;
  const out: string[] = [];
  for (const c of row.slice(i + 1)) {
    if (!norm(c)) break;
    if (parseNumber(c, true) === undefined && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(norm(c))) break;
    out.push(norm(c));
  }
  return out;
}

/** Lit un relevé consolidé déjà découpé par `parseCsv`. */
export function parseRevolutConsolidated(rows: string[][]): ConsolidatedParse {
  const accounts = new Map<string, ConsolidatedAccount>();
  const skipped = new Set<string>();
  let product: ConsolidatedProduct | 'investment' | undefined;
  let mode: 'summary' | 'statement' | undefined;
  let current: ConsolidatedAccount | undefined;
  let table: { balance: number; distributed: number; label: number } | undefined;
  let investmentRows = 0;
  const seen = new Map<string, number>();
  let endDate: string | undefined;
  const lastPerDay = new Map<string, Map<string, number>>();

  for (const row of rows) {
    const first = norm(row[0]);
    const filled = row.filter((c) => norm(c)).length;

    if (/^-{5,}$/.test(first)) {
      current = undefined;
      table = undefined;
      continue;
    }
    // Titre de section : « <Produit> Récapitulatifs » / « <Produit> Relevés de transactions ».
    if (filled === 1 && (SUMMARY_SUFFIX.test(first) || STATEMENT_SUFFIX.test(first))) {
      mode = SUMMARY_SUFFIX.test(first) ? 'summary' : 'statement';
      const name = first.replace(SUMMARY_SUFFIX, '').replace(STATEMENT_SUFFIX, '');
      product = PRODUCTS.find((p) => p.re.test(name))?.product;
      if (!product) skipped.add(name);
      current = undefined;
      table = undefined;
      continue;
    }
    if (!product) continue;

    // Intitulé de compte : une seule cellule, devise entre parenthèses.
    const titled = filled === 1 ? first.match(/^(.*\S)\s*\(([A-Z]{3})\)$/) : null;
    if (titled && product !== 'investment') {
      const title = `${titled[1]} (${titled[2]})`;
      const key = `${product}:${title.toLowerCase()}`;
      current = accounts.get(key);
      if (!current) {
        current = {
          key,
          product,
          title,
          currency: titled[2],
          type: ACCOUNT_TYPES[product],
          history: [],
          interest: [],
          transactionCount: 0,
        };
        accounts.set(key, current);
      }
      table = undefined;
      continue;
    }

    if (product === 'investment') {
      if (mode === 'statement' && parseStatementDate(first)) investmentRows++;
      continue;
    }
    if (!current) continue;

    if (mode === 'summary') {
      const closing = valuesAfter(row, CLOSING);
      if (closing && closing.length > 0) {
        const eur = closing.find((v) => v.includes('€'));
        const native = closing.find((v) => !v.includes('€'));
        current.closingEur = parseNumber(eur ?? closing[0], true);
        current.closingNative = current.currency === 'EUR' ? current.closingEur : parseNumber(native, true);
      }
      const resp = valuesAfter(row, RESPONSIBILITY);
      if (resp?.[0] && current.ownershipPct === undefined) {
        const pct = parseNumber(resp[0]);
        if (pct !== undefined && pct > 0 && pct < 100) current.ownershipPct = pct;
      }
      const isin = valuesAfter(row, ISIN);
      if (isin?.[0] && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin[0])) current.isin = isin[0];
      continue;
    }

    // Relevé de transactions.
    if (lower(first) === 'date') {
      const header = row.map(lower);
      table = {
        balance: header.findIndex((h) => BALANCE.includes(h)),
        distributed: header.findIndex((h) => /distribu/.test(h)),
        label: header.findIndex((h) => h === 'description'),
      };
      continue;
    }
    if (!table) continue;
    if (lower(first) === 'total') {
      table = undefined;
      continue;
    }
    const date = parseStatementDate(first);
    if (!date) continue;
    current.transactionCount++;
    if (!endDate || date > endDate) endDate = date;
    if (current.product === 'current' && table.balance >= 0) {
      const bal = parseNumber(row[table.balance], true);
      if (bal !== undefined) {
        const days = lastPerDay.get(current.key) ?? new Map<string, number>();
        days.set(date, bal); // ligne la plus basse du jour = solde de fin de journée
        lastPerDay.set(current.key, days);
      }
    } else if (current.product === 'mmf' && table.distributed >= 0) {
      const amount = parseNumber(row[table.distributed], true);
      if (amount !== undefined && amount !== 0) {
        const label = table.label >= 0 ? norm(row[table.label]) || undefined : undefined;
        const base = ['rvc', current.key, date, label ?? '', String(amount)].join('|');
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        current.interest.push({ externalId: n === 1 ? base : `${base}#${n}`, date, amountEur: Math.abs(amount), label });
      }
    }
  }

  for (const acc of accounts.values()) {
    acc.history = [...(lastPerDay.get(acc.key) ?? new Map()).entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([date, balanceEur]) => ({ date, balanceEur }));
  }
  return { accounts: [...accounts.values()], endDate, skippedProducts: [...skipped], investmentRows };
}

/** Avertissements à afficher avant l'import (produits ignorés, opérations sur actions absentes). */
export function consolidatedWarnings(parse: ConsolidatedParse): string[] {
  const out: string[] = [];
  if (parse.skippedProducts.length > 0) {
    out.push(i18next.t('errors.rvc_produits_ignores', { products: parse.skippedProducts.join(', ') }));
  }
  if (parse.investmentRows > 0) out.push(i18next.t('errors.rvc_actions_non_importees', { count: parse.investmentRows }));
  return out;
}

/** Comptes cochés par défaut : ceux qui ont un solde ou des opérations, hors comptes courants déjà
 *  suivis par Enable Banking (sinon ils compteraient deux fois). */
export function defaultSelection(parse: ConsolidatedParse, hasBankSync: boolean): string[] {
  return parse.accounts
    .filter((a) => (a.transactionCount > 0 || (a.closingEur ?? 0) !== 0) && !(hasBankSync && a.product === 'current'))
    .map((a) => a.key);
}

const externalIdOf = (acc: ConsolidatedAccount) => `revolut-conso:${acc.key}`;

/** Compte déjà alimenté par un import précédent de ce relevé, s'il existe. */
export function existingConsolidatedAccount(acc: ConsolidatedAccount): Account | undefined {
  const { accounts, connections } = useStore.getState();
  const ids = new Set(connections.filter((c) => c.provider === 'revolut').map((c) => c.id));
  return accounts.find((a) => a.connectionId && ids.has(a.connectionId) && a.externalId === externalIdOf(acc));
}

/** Écrit les comptes choisis : compte, solde, historique de soldes (snapshots), intérêts. */
export function applyRevolutConsolidated(parse: ConsolidatedParse, selectedKeys: string[]): { accountIds: string[] } {
  const store = useStore.getState();
  const conn =
    store.connections.find((c) => c.provider === 'revolut') ??
    store.upsertConnection({ provider: 'revolut', label: 'Revolut' });
  const end = parse.endDate ?? todayKey();
  const accountIds: string[] = [];

  for (const acc of parse.accounts.filter((a) => selectedKeys.includes(a.key))) {
    const existing = existingConsolidatedAccount(acc);
    // Un relevé plus ancien que le dernier importé complète l'historique sans toucher au solde.
    const newest = !existing?.importedThrough || end >= existing.importedThrough;
    const supported = (CURRENCIES as string[]).includes(acc.currency);
    const account = useStore.getState().upsertAccount({
      ...(existing ?? {}),
      id: existing?.id ?? uid(),
      name: existing?.name ?? acc.title,
      type: existing?.type ?? acc.type,
      institution: existing?.institution ?? 'Revolut',
      currency: existing?.currency ?? (supported ? (acc.currency as Currency) : 'EUR'),
      ownershipPct: existing ? existing.ownershipPct : acc.ownershipPct,
      connectionId: existing?.connectionId ?? conn.id,
      externalId: externalIdOf(acc),
      ...(newest
        ? {
            cashBalance: (supported ? acc.closingNative : acc.closingEur) ?? existing?.cashBalance ?? 0,
            importedThrough: end,
          }
        : {}),
    });
    accountIds.push(account.id);

    // Un point par jour : ré-importer réécrit les mêmes jours, jamais de doublon.
    for (const h of acc.history) useStore.getState().recordSnapshot(account.id, h.balanceEur, 'sync', h.date);
    if (newest && acc.closingEur !== undefined) {
      useStore.getState().recordSnapshot(account.id, acc.closingEur, 'sync', end);
    }

    if (acc.interest.length > 0) {
      const dates = acc.interest.map((i) => i.date).sort();
      useStore.getState().mergeCashFlows(
        account.id,
        acc.interest.map((i) => ({
          externalId: i.externalId,
          date: i.date,
          kind: 'interest' as const,
          amount: i.amountEur,
          label: i.label,
          isin: acc.isin,
        })),
        dates[0],
        dates[dates.length - 1]
      );
    }
  }
  useStore.getState().upsertConnection({ ...conn, lastSync: new Date().toISOString(), lastError: undefined });
  return { accountIds };
}

/** Fichier Revolut choisi par l'utilisateur : relevé du compte Actions ou relevé consolidé. */
export type RevolutFile = { kind: 'stocks'; parse: RevolutCsvParse } | { kind: 'consolidated'; parse: ConsolidatedParse };

/** Reconnaît le type de relevé et le lit. Lève `RevolutCsvError` pour un fichier inconnu. */
export function parseRevolutFile(text: string): RevolutFile {
  const rows = parseCsv(text);
  if (isConsolidatedStatement(rows)) return { kind: 'consolidated', parse: parseRevolutConsolidated(rows) };
  return { kind: 'stocks', parse: parseRevolutCsv(text) };
}
