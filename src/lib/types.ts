/** Modèle de données central de l'application. */
import i18next from './i18n';

/** Proxy réactif : lit la traduction courante à chaque accès (`LABELS[key]`),
 *  pas de recalcul/re-render nécessaire au changement de langue. */
function createLabelProxy<T extends string>(prefix: string): Record<T, string> {
  return new Proxy({} as Record<T, string>, {
    get(_target, prop: string) {
      return i18next.t(`${prefix}.${prop}`);
    },
  });
}

export type AccountType =
  | 'courant'
  | 'livret'
  | 'pea'
  | 'cto'
  | 'assurance_vie'
  | 'per'
  | 'private_equity'
  | 'crypto'
  | 'immobilier'
  | 'autre';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = createLabelProxy('accountTypes');

export const ACCOUNT_TYPE_ORDER: AccountType[] = [
  'courant',
  'livret',
  'pea',
  'cto',
  'assurance_vie',
  'per',
  'private_equity',
  'crypto',
  'immobilier',
  'autre',
];

/**
 * Palette catégorielle sombre validée (contraste ≥ 3:1 sur #0F172A, ordre
 * optimisé daltonisme) ; « autre » est le gris neutre réservé au divers.
 */
export const ACCOUNT_TYPE_COLORS_CLASSIQUE: Record<AccountType, string> = {
  courant: '#3987e5',
  livret: '#199e70',
  pea: '#c98500',
  cto: '#008300',
  assurance_vie: '#9085e9',
  per: '#e66767',
  private_equity: '#22b8d4',
  crypto: '#d55181',
  immobilier: '#d95926',
  autre: '#64748B',
};

export const ACCOUNT_TYPE_COLORS_OR: Record<AccountType, string> = {
  courant: '#8FADC9',
  livret: '#8FC2A6',
  pea: '#D9C07A',
  cto: '#C9954E',
  assurance_vie: '#B0A0C9',
  per: '#C98FA0',
  private_equity: '#7FBFBF',
  crypto: '#B98FC9',
  immobilier: '#C98060',
  autre: '#9C9C9C',
};

export const ACCOUNT_TYPE_COLORS: Record<AccountType, string> = { ...ACCOUNT_TYPE_COLORS_OR };

export function setAccountTypeColors(themeName: 'classique' | 'or'): void {
  const palette = themeName === 'classique' ? ACCOUNT_TYPE_COLORS_CLASSIQUE : ACCOUNT_TYPE_COLORS_OR;
  (Object.keys(palette) as AccountType[]).forEach((k) => {
    ACCOUNT_TYPE_COLORS[k] = palette[k];
  });
}

/** Profil de risque déclaratif utilisé par les suggestions de répartition (voir
 * `diversification.ts`) : une préférence choisie par l'utilisateur, pas une évaluation
 * d'adéquation réglementaire. */
export type RiskProfile = 'prudent' | 'equilibre' | 'dynamique' | 'personnalise';

/** Profils dont la répartition cible est fixée par l'app (`personnalise` = celle de l'utilisateur). */
export type PresetRiskProfile = Exclude<RiskProfile, 'personnalise'>;

export const RISK_PROFILE_LABELS: Record<RiskProfile, string> = createLabelProxy('riskProfiles');

export const RISK_PROFILE_ORDER: RiskProfile[] = ['prudent', 'equilibre', 'dynamique', 'personnalise'];

/** Grandes poches utilisées pour comparer la répartition actuelle à un profil de référence
 * (voir `diversification.ts`) — regroupement d'`AccountType`, pas une classe d'actif réelle. */
export type AllocationBucket = 'liquidites' | 'fonds_euro_per' | 'actions_marches' | 'crypto';

export const ALLOCATION_BUCKET_LABELS: Record<AllocationBucket, string> =
  createLabelProxy('allocationBuckets');

export const ALLOCATION_BUCKET_ORDER: AllocationBucket[] = ['liquidites', 'fonds_euro_per', 'actions_marches', 'crypto'];

/** Répartition cible du profil `personnalise`, **en %** par poche (somme = 100 une fois
 * enregistrée ; un import mal formé est renormalisé au calcul). */
export type CustomAllocation = Record<AllocationBucket, number>;

/** Point de départ de la répartition personnalisée : celle du profil équilibré. */
export const DEFAULT_CUSTOM_ALLOCATION: CustomAllocation = {
  liquidites: 20,
  fonds_euro_per: 35,
  actions_marches: 40,
  crypto: 5,
};

/** Valide une répartition venue de l'extérieur (import) : chaque poche est un nombre fini ≥ 0 et
 * la somme est > 0. Renvoie `null` sinon — l'appelant garde alors sa valeur actuelle. */
export function sanitizeCustomAllocation(value: unknown): CustomAllocation | null {
  if (!value || typeof value !== 'object') return null;
  const src = value as Record<string, unknown>;
  const out = {} as CustomAllocation;
  let sum = 0;
  for (const bucket of ALLOCATION_BUCKET_ORDER) {
    const v = src[bucket];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
    out[bucket] = v;
    sum += v;
  }
  return sum > 0 ? out : null;
}

export function isRiskProfile(value: unknown): value is RiskProfile {
  return typeof value === 'string' && (RISK_PROFILE_ORDER as string[]).includes(value);
}

/** `revolut` : import de relevés CSV uniquement (aucun identifiant, jamais synchronisé en ligne). */
export type ConnectorProvider =
  | 'binance'
  | 'kraken'
  | 'enablebanking'
  | 'traderepublic'
  | 'fortuneo'
  | 'boursobank'
  | 'revolut';

/** Devises gérées. L'EUR est la devise de référence : tout est converti en EUR à l'affichage. */
export type Currency = 'EUR' | 'USD' | 'CHF';

export const CURRENCIES: Currency[] = ['EUR', 'USD', 'CHF'];

export const CURRENCY_LABELS: Record<Currency, string> = createLabelProxy('currencies');

/** Taux de conversion : 1 unité de devise → EUR. Mis à jour via l'API BCE (frankfurter). */
export type FxRates = Record<Currency, number>;

/** Valeurs de repli tant qu'aucun taux n'a été récupéré (ordre de grandeur mi-2026). */
export const DEFAULT_FX_RATES: FxRates = { EUR: 1, USD: 0.86, CHF: 1.07 };

export interface AccountFees {
  /** Frais d'entrée / de versement, en % */
  entryPct?: number;
  /** Frais de gestion annuels, en % */
  managementPct?: number;
  /** Droits de garde / frais fixes annuels, en € */
  custodyAnnual?: number;
  notes?: string;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  /** Établissement (ex : Boursorama, Binance…) */
  institution?: string;
  /** Devise du compte ; absent = EUR (rétro-compatibilité des anciens exports) */
  currency?: Currency;
  /** Solde en espèces / liquidités (hors lignes de placement), dans la devise du compte */
  cashBalance?: number;
  /** Quote-part détenue du compte, en % (SCI/indivision sur un compte immobilier).
   *  Absent = 100 %. Pondère la contribution du compte au patrimoine (pas son solde affiché). */
  ownershipPct?: number;
  fees?: AccountFees;
  /** Date d'ouverture fiscale du compte (YYYY-MM-DD), essentielle pour l'antériorité PEA / Assurance-Vie */
  openingDate?: string;
  /** Id de la connexion si le compte est synchronisé automatiquement */
  connectionId?: string;
  /** Identifiant du compte chez le fournisseur externe */
  externalId?: string;
  /** PEA : cumul des versements (EUR), saisi à la main ou remonté par le connecteur.
   *  Les retraits ne le diminuent pas — c'est la règle du plafond légal. */
  peaDeposits?: number;
  /** PEA : plafond de versements remonté par le connecteur ; absent = `PEA_CEILING_EUR`. */
  peaCeiling?: number;
  /** Compte alimenté par relevé importé : dernier jour couvert par le relevé le plus récent
   *  (YYYY-MM-DD). Un relevé plus ancien n'écrase pas le solde courant. */
  importedThrough?: string;
  createdAt: string; // ISO
  archived?: boolean;
}

/** Plafond légal de versements d'un PEA classique (EUR). */
export const PEA_CEILING_EUR = 150_000;

/**
 * Flux d'espèces constaté sur un compte : versement / retrait (argent qui entre ou sort de
 * l'enveloppe) ou revenu reçu (dividende d'un titre, intérêts). Sert à séparer l'effort
 * d'épargne de la performance, et au suivi des dividendes.
 */
export type CashFlowKind = 'deposit' | 'withdrawal' | 'dividend' | 'interest';

export interface CashFlow {
  id: string;
  accountId: string;
  /** Jour au format YYYY-MM-DD */
  date: string;
  kind: CashFlowKind;
  /** Montant en EUR, toujours positif (le sens est porté par `kind`). */
  amount: number;
  label?: string;
  /** Titre à l'origine du revenu (dividendes). */
  isin?: string;
  /** Identifiant de l'opération chez le fournisseur : évite les doublons d'une synchro à l'autre. */
  externalId?: string;
}

export type PriceSource = 'yahoo' | 'coingecko' | 'exchange' | 'manual';

/** Secteur GICS simplifié, utilisé par les suggestions de diversification sectorielle
 * (voir `diversification.ts`) — ensemble fermé pour normaliser des libellés hétérogènes
 * venus de sources externes (JustETF, Yahoo, CoinGecko), même logique que
 * `AllocationBucket`. */
export type SectorKey =
  | 'technology'
  | 'financials'
  | 'healthcare'
  | 'consumer_discretionary'
  | 'consumer_staples'
  | 'industrials'
  | 'energy'
  | 'materials'
  | 'utilities'
  | 'real_estate'
  | 'communication'
  | 'crypto'
  | 'other';

export const SECTOR_LABELS: Record<SectorKey, string> = createLabelProxy('sectors');

/** Pays de l'émetteur (ISIN) ou de domiciliation (JustETF), utilisé par les suggestions de
 * diversification géographique. Couvre la quasi-totalité des marchés mondiaux présents dans
 * les indices MSCI World, EM et Frontier ; `autre` couvre le reste. */
export type CountryCode =
  // Europe occidentale
  | 'FR'
  | 'DE'
  | 'IT'
  | 'ES'
  | 'NL'
  | 'BE'
  | 'LU'
  | 'IE'
  | 'GB'
  | 'CH'
  | 'SE'
  | 'DK'
  | 'NO'
  | 'FI' // Finlande
  | 'AT' // Autriche
  | 'PT' // Portugal
  | 'GR' // Grèce
  | 'IS' // Islande
  // Europe de l'Est / Émergents Europe
  | 'PL' // Pologne
  | 'CZ' // République tchèque
  | 'HU' // Hongrie
  | 'RO' // Roumanie
  | 'TR' // Turquie
  // Amérique du Nord
  | 'US'
  | 'CA'
  | 'MX' // Mexique
  // Amérique latine
  | 'BR'
  | 'CL' // Chili
  | 'CO' // Colombie
  | 'PE' // Pérou
  | 'AR' // Argentine
  // Asie développée
  | 'JP'
  | 'AU'
  | 'NZ' // Nouvelle-Zélande
  | 'SG' // Singapour
  | 'HK' // Hong Kong
  // Asie émergente
  | 'CN'
  | 'TW'
  | 'KR'
  | 'IN'
  | 'TH' // Thaïlande
  | 'MY' // Malaisie
  | 'ID' // Indonésie
  | 'PH' // Philippines
  | 'VN' // Vietnam
  | 'PK' // Pakistan
  // Moyen-Orient / Afrique du Nord
  | 'SA' // Arabie saoudite
  | 'AE' // Émirats arabes unis
  | 'QA' // Qatar
  | 'KW' // Koweït
  | 'BH' // Bahreïn
  | 'OM' // Oman
  | 'IL' // Israël
  | 'EG' // Égypte
  | 'MA' // Maroc
  // Afrique subsaharienne
  | 'ZA' // Afrique du Sud
  | 'NG' // Nigeria
  | 'KE' // Kenya
  // Autre
  | 'autre';

export const COUNTRY_LABELS: Record<CountryCode, string> = createLabelProxy('countries');

export interface Holding {
  id: string;
  accountId: string;
  /** Nom du fonds / de la ligne (ex : "Lyxor PEA Monde") */
  name: string;
  /** Ticker Yahoo (ex : WPEA.PA), id CoinGecko (ex : bitcoin) ou symbole exchange */
  symbol?: string;
  priceSource: PriceSource;
  isin?: string;
  /** Devise de la ligne si différente de celle du compte ; absent = devise du compte */
  currency?: Currency;
  quantity: number;
  /** Dernier cours unitaire connu, dans la devise de la ligne */
  unitPrice?: number;
  unitPriceDate?: string; // ISO
  /** Prix de revient unitaire (PRU), dans la devise de la ligne */
  buyPrice?: number;
  /** Frais courants du fonds, en % */
  feesPct?: number;
  /** Répartition sectorielle (voir `diversification.ts`) : une action = une entrée à 100 %,
   * un ETF/fonds = la ventilation JustETF. Poids sommant à 1. */
  sectorWeights?: { sector: SectorKey; weight: number }[];
  /** Pays de l'émetteur (action) ou de domiciliation (fonds) — approximatif pour un fonds,
   * seule info dispo hors `countryWeights`. */
  country?: CountryCode;
  /** Ventilation géographique réelle (look-through JustETF ou `referenceEtfs.ts`).
   * Prioritaire sur `country` si présente. */
  countryWeights?: { country: CountryCode; weight: number }[];
  /** 10 principales positions du fonds extraites de JustETF */
  topHoldings?: { isin?: string; name: string; weight: number }[];
  classificationSource?: 'isin' | 'yahoo' | 'coingecko' | 'reference' | 'justetf';
  /** Marque la ligne comme déjà traitée par `classifyHoldings` (succès ou non). */
  classifiedAt?: string; // ISO
  /** Si toutes les sources échouent à trouver secteur/pays, contient la date ISO avant
   * laquelle il ne faut pas re-tenter la classification (cooldown de 7 jours par défaut). */
  classificationRetryAfter?: string; // ISO
  notes?: string;
  /** Identifiant de la ligne chez sa source (ex. `revolut:AAPL`) : permet à une resynchro / un
   *  ré-import de retrouver la ligne même si son ticker a été corrigé entre-temps. */
  sourceKey?: string;
}

/** Nature d'une opération d'un relevé de compte-titres importé (voir `imports/revolut.ts`). */
export type InvestmentOpKind =
  | 'buy'
  | 'sell'
  | 'split'
  | 'dividend'
  | 'dividend_tax'
  | 'deposit'
  | 'withdrawal'
  | 'fee'
  | 'reward'
  | 'transfer';

/**
 * Opération d'un relevé importé (CSV Revolut). Le journal des opérations est la source de vérité
 * du compte : lignes, liquidités et flux en sont recalculés après chaque import.
 */
export interface InvestmentOp {
  id: string;
  accountId: string;
  /** Empreinte de la ligne source : clé de dédoublonnage d'un import à l'autre. */
  externalId: string;
  /** Horodatage ISO UTC normalisé à la milliseconde (`…T13:30:10.514Z`). */
  timestamp: string;
  kind: InvestmentOpKind;
  ticker?: string;
  quantity?: number;
  /** Cours unitaire, dans `currency`. */
  price?: number;
  /** Montant de la ligne dans `currency`, signé comme dans le fichier. */
  amount: number;
  /** Devise de la ligne (code ISO, pas forcément une `Currency` gérée : GBP…). */
  currency: string;
  /** Unités de `currency` pour 1 € au moment de l'opération (colonne « FX Rate »). */
  fxRate?: number;
  /** Libellé brut du type dans le fichier (ex. `BUY - MARKET`). */
  sourceType: string;
  source: 'revolut-csv';
}

export type SnapshotSource = 'manual' | 'sync' | 'auto';

/** Valeur totale d'un compte à une date donnée — la matière première des courbes. */
export interface Snapshot {
  id: string;
  accountId: string;
  /** Jour au format YYYY-MM-DD (un snapshot max par jour et par compte) */
  date: string;
  value: number;
  source: SnapshotSource;
  /** +/- value latente en EUR des lignes avec PRU ce jour-là (absent : pas de PRU, ou
   *  snapshot antérieur à leur enregistrement). Alimente la vue « Performance (%) ». */
  gain?: number;
  /** Prix de revient en EUR (Σ PRU × quantité) des mêmes lignes — dénominateur de `gain`. */
  cost?: number;
}

export interface Connection {
  id: string;
  provider: ConnectorProvider;
  label: string;
  createdAt: string;
  lastSync?: string;
  lastError?: string;
}

export const PROVIDER_LABELS: Record<ConnectorProvider, string> = createLabelProxy('providers');

export type Period = '1J' | '1S' | '1M' | '3M' | '6M' | '1A' | 'YTD' | 'MAX';

export const PERIODS: Period[] = ['1J', '1S', '1M', '3M', '6M', '1A', 'YTD', 'MAX'];

/** Échelles affichées directement (5 puces) ; les autres passent dans le menu déroulant. */
export const PERIODS_PRIMARY: Period[] = ['1J', '1S', '1M', '1A', 'MAX'];
export const PERIODS_SECONDARY: Period[] = ['3M', '6M', 'YTD'];

/** Mode d'affichage des graphiques historiques : valeur en devise ou performance en %. */
export type ChartMode = 'value' | 'percent';
export const CHART_MODES: readonly ChartMode[] = ['value', 'percent'] as const;

// ─── Immobilier ──────────────────────────────────────────────────────────────

export type PropertyKind = 'appartement' | 'maison' | 'terrain' | 'immeuble' | 'parking' | 'autre';

export const PROPERTY_KIND_LABELS: Record<PropertyKind, string> = createLabelProxy('propertyTypes');

export const PROPERTY_KIND_ORDER: PropertyKind[] = [
  'appartement',
  'maison',
  'terrain',
  'immeuble',
  'parking',
  'autre',
];

/** Comment on estime la valeur actuelle du bien. */
export type ValuationMode = 'index' | 'manual' | 'local';

/** Localisation géocodée de `Property.address` (cache, pour éviter de re-géocoder). */
export interface PropertyGeo {
  inseeCode: string;
  postalCode?: string;
  lat: number;
  lon: number;
  label: string;
}

/** Dernière estimation calculée à partir de ventes DVF comparables à proximité. */
export interface LocalEstimate {
  pricePerM2: number;
  sampleSize: number;
  /** Échelle géographique effectivement utilisée (commune privilégiée, département si trop peu de ventes locales). */
  scope: 'commune' | 'departement';
  computedAt: string; // ISO
  /** Dernier mois (YYYY-MM) couvert par la série DVF utilisée — DVF paraît avec plusieurs mois de retard. */
  dataThrough?: string;
}

/** Un bien immobilier physique (distinct des comptes bancaires). */
export interface Property {
  id: string;
  name: string;
  kind: PropertyKind;
  address?: string;
  /** Prix d'acquisition (net vendeur), dans la devise du bien. */
  purchasePrice: number;
  /** Frais d'acquisition (notaire, agence…) — optionnel, pour le prix de revient. */
  purchaseCosts?: number;
  purchaseDate: string; // YYYY-MM-DD
  /** Surface en m² (affichage prix/m²) ; non nécessaire à l'estimation. */
  surface?: number;
  /** 'index' = réévaluation auto via l'indice national ; 'manual' = valeur saisie ;
   *  'local' = estimation via ventes DVF comparables à proximité. */
  valuationMode: ValuationMode;
  /** Valeur saisie manuellement (surcharge de l'indice) si mode manuel. */
  manualValue?: number;
  /** Localisation géocodée de `address`, calculée pour le mode 'local'. */
  geo?: PropertyGeo;
  /** Dernière estimation locale calculée (mode 'local'). */
  localEstimate?: LocalEstimate;
  /** Devise du bien ; absent = EUR. */
  currency?: Currency;
  /** Quote-part détenue, en % (SCI, indivision…). Absent = 100 % (détention pleine).
   *  Appliquée à la valeur ET à la dette dans le calcul du patrimoine. */
  ownershipPct?: number;
  notes?: string;
  createdAt: string; // ISO
  archived?: boolean;
}

/** Palier d'un prêt échelonné : une mensualité constante pendant `months` mois. */
export interface LoanStep {
  /** Durée du palier, en mois. */
  months: number;
  /** Mensualité hors assurance sur ce palier, dans la devise du prêt ;
   *  auto-calculée (amortissante sur la durée restante) si absente. */
  monthlyPayment?: number;
}

/** Un prêt amortissable (mensualités constantes ou paliers) : crédit immobilier
 *  rattaché à un bien, ou prêt conso sans rattachement. */
export interface Loan {
  id: string;
  /** Bien financé ; absent = prêt conso (non rattaché à un bien). */
  propertyId?: string;
  name: string;
  lender?: string;
  /** Capital emprunté, dans la devise du prêt. */
  principal: number;
  /** Taux nominal annuel, en % (ex : 3.2). */
  annualRate: number;
  /** Durée totale du prêt, en mois (= somme des paliers si `steps` est défini). */
  termMonths: number;
  startDate: string; // YYYY-MM-DD (première échéance)
  /** Mensualité hors assurance, dans la devise du prêt ; calculée si absente. Ignorée si `steps`. */
  monthlyPayment?: number;
  /** Paliers de remboursement (prêt échelonné). Si présent et non vide, remplace
   *  `monthlyPayment` : la durée effective = somme des paliers. */
  steps?: LoanStep[];
  /** Assurance emprunteur mensuelle, dans la devise du prêt (optionnel). */
  insuranceMonthly?: number;
  /** Devise du prêt ; absent = EUR. */
  currency?: Currency;
  notes?: string;
  createdAt: string; // ISO
}

/** Point de l'indice des prix des logements (base 100 en 2015). date = YYYY-MM-DD. */
export interface HousePricePoint {
  date: string;
  value: number;
}

// ─── Objectifs ─────────────────────────────────────────────────────────────

export type ObjectiveCategory = 'epargne_precaution' | 'projet_long_terme' | 'projet_court_terme';

export const OBJECTIVE_CATEGORY_LABELS: Record<ObjectiveCategory, string> = createLabelProxy('objectives');

export const OBJECTIVE_CATEGORY_ORDER: ObjectiveCategory[] = [
  'epargne_precaution',
  'projet_long_terme',
  'projet_court_terme',
];

/** Un objectif financier défini par l'utilisateur (épargne de précaution, projet…). */
export interface Objective {
  id: string;
  category: ObjectiveCategory;
  createdAt: string; // ISO

  /** epargne_precaution : nombre de mois de dépenses visé (1 à 24). */
  securityMonths?: number;
  /** epargne_precaution : dépenses vitales mensuelles (crédits, loyers, alimentation,
   * énergie, assurances…), en EUR. Base du montant cible (× securityMonths). Le nom du
   * champ est conservé pour la compatibilité des sauvegardes existantes. */
  monthlyExpenses?: number;
  /** epargne_precaution : revenus nets mensuels du foyer, en EUR (optionnel). Sert à
   * calculer la durée suggérée (voir `suggestPrecaution` dans `objectives.ts`). */
  monthlyIncome?: number;

  /** projet_long_terme / projet_court_terme */
  name?: string;
  targetAmount?: number;
  /** projet_long_terme uniquement : montant à garder de côté une fois l'objectif atteint,
   * réservé en plus de l'épargne de précaution. */
  bufferAmount?: number;
  deadline?: string; // YYYY-MM-DD
}

// ─── Projections ───────────────────────────────────────────────────────────

export interface ProjectionSettings {
  /** Horizon temporel en années (ex : 3, 5, 10, 15, 20, 30) */
  horizonYears: number;
  /** Mode de taux : 'custom' (saisie manuelle) ou 'historical' (basé sur le passé) */
  rateMode: 'custom' | 'historical';
  /** Taux de rendement annuel brut en % en mode custom (ex : 5.0 pour 5 %) */
  customRatePct: number;
  /** Période historique de référence pour le calcul du CAGR (ex : '1A') */
  historicalPeriod: Period;
  /** Épargne mensuelle additionnelle versée chaque mois en EUR */
  monthlyContribution: number;
  /** Frais annuels de gestion / enveloppe en % (ex : 0.5 pour 0.5 %) */
  annualFeesPct: number;
  /** Ajuster les valeurs selon l'inflation pour visualiser en euros constants */
  adjustForInflation: boolean;
  /** Taux annuel d'inflation estimé en % (ex : 2.0 pour 2 %) */
  inflationRatePct: number;
  /** Visualisation nette (déduction du capital restant dû) ou brute */
  net: boolean;
  /** Inclure les biens immobiliers et leurs crédits associés */
  includeRealEstate: boolean;
  /** Taux de croissance annuel estimé de l'immobilier en % (défaut 1.0 %) */
  realEstateGrowthPct: number;
}

export interface SavedProjection {
  id: string;
  name: string;
  description?: string;
  createdAt: string; // ISO
  updatedAt?: string; // ISO
  settings: ProjectionSettings;
}

export const DEFAULT_PROJECTION_SETTINGS: ProjectionSettings = {
  horizonYears: 10,
  rateMode: 'custom',
  customRatePct: 5.0,
  historicalPeriod: '1A',
  monthlyContribution: 0,
  annualFeesPct: 0.0,
  adjustForInflation: false,
  inflationRatePct: 2.0,
  net: true,
  includeRealEstate: true,
  realEstateGrowthPct: 1.0,
};

// ─── Budget : entrées / sorties d'argent récurrentes ────────────────────────

/** Nature d'un flux récurrent : revenu, dépense, ou versement d'épargne programmé. */
export type BudgetKind = 'income' | 'expense' | 'saving';

export const BUDGET_KINDS: BudgetKind[] = ['income', 'expense', 'saving'];

export const BUDGET_KIND_LABELS: Record<BudgetKind, string> = createLabelProxy('budgetKinds');

/** Périodicité de saisie ; tout est ramené au mois dans `budget.ts`. */
export type BudgetFrequency = 'monthly' | 'quarterly' | 'yearly';

export const BUDGET_FREQUENCIES: BudgetFrequency[] = ['monthly', 'quarterly', 'yearly'];

export const BUDGET_FREQUENCY_LABELS: Record<BudgetFrequency, string> = createLabelProxy('budgetFrequencies');

export type BudgetCategory =
  // revenus
  | 'salaire'
  | 'independant'
  | 'locatif'
  | 'pension'
  | 'aides'
  | 'placements'
  | 'autre_revenu'
  // dépenses
  | 'logement'
  | 'energie'
  | 'alimentation'
  | 'transport'
  | 'assurance'
  | 'sante'
  | 'telecom'
  | 'impots'
  | 'enfants'
  | 'credit'
  | 'loisirs'
  | 'autre_depense'
  // épargne programmée
  | 'versement_epargne'
  | 'versement_investissement'
  | 'autre_epargne';

export const BUDGET_CATEGORY_LABELS: Record<BudgetCategory, string> = createLabelProxy('budgetCategories');

/** Catégories proposées pour chaque nature de flux (la première est le défaut). */
export const BUDGET_CATEGORIES: Record<BudgetKind, BudgetCategory[]> = {
  income: ['salaire', 'independant', 'locatif', 'pension', 'aides', 'placements', 'autre_revenu'],
  expense: [
    'logement',
    'energie',
    'alimentation',
    'transport',
    'assurance',
    'sante',
    'telecom',
    'impots',
    'enfants',
    'credit',
    'loisirs',
    'autre_depense',
  ],
  saving: ['versement_epargne', 'versement_investissement', 'autre_epargne'],
};

/** Catégories de dépenses pré-cochées « vitales » (incompressibles) à la saisie —
 * l'utilisateur reste libre de décocher. */
export const BUDGET_ESSENTIAL_DEFAULT: BudgetCategory[] = [
  'logement',
  'energie',
  'alimentation',
  'transport',
  'assurance',
  'sante',
  'impots',
  'enfants',
  'credit',
];

/** Un flux d'argent récurrent saisi par l'utilisateur (montant en EUR). */
export interface BudgetItem {
  id: string;
  kind: BudgetKind;
  label: string;
  /** Montant par période (`frequency`), en EUR, toujours positif. */
  amount: number;
  frequency: BudgetFrequency;
  category: BudgetCategory;
  /** Dépense vitale / incompressible (uniquement pour `kind: 'expense'`). */
  essential?: boolean;
  createdAt: string; // ISO
}
