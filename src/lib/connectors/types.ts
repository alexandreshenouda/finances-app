/** Interface commune des connecteurs de synchronisation. */
import type { AccountType, CashFlowKind, PriceSource } from '../types';

/** Ligne renvoyée par un connecteur, déjà valorisée en EUR. */
export interface ExternalHolding {
  name: string;
  symbol?: string;
  isin?: string;
  quantity: number;
  unitPriceEur: number;
  /** Prix de revient unitaire en EUR, si le fournisseur l'expose (→ +/- value latente). */
  buyPriceEur?: number;
  /** Identifiant stable de la ligne chez la source : prioritaire pour retrouver la ligne existante. */
  sourceKey?: string;
  /** Source des cours ensuite (défaut `exchange` : le connecteur fournit le cours). */
  priceSource?: PriceSource;
  /** `unitPriceEur` n'est qu'un repli (dernier cours d'achat/vente d'un relevé) : un cours déjà
   *  connu sur la ligne existante est conservé. */
  priceIsEstimate?: boolean;
}

/** Flux d'espèces (versement, retrait, dividende, intérêts) renvoyé par un connecteur. */
export interface ExternalCashFlow {
  /** Identifiant stable de l'opération chez le fournisseur (dédoublonnage). */
  externalId: string;
  /** Jour au format YYYY-MM-DD */
  date: string;
  kind: CashFlowKind;
  /** Montant en EUR, toujours positif. */
  amountEur: number;
  label?: string;
  isin?: string;
}

/** Compte renvoyé par un connecteur. */
export interface ExternalAccount {
  /** Identifiant stable chez le fournisseur (pour re-matcher au prochain sync) */
  externalId: string;
  name: string;
  type: AccountType;
  institution: string;
  cashBalanceEur?: number;
  holdings: ExternalHolding[];
  /** Flux récents du compte, si le fournisseur expose un historique. */
  cashFlows?: ExternalCashFlow[];
  /** Jour (YYYY-MM-DD) à partir duquel `cashFlows` est l'historique COMPLET du compte : les
   *  flux déjà importés depuis cette date et absents de la liste sont alors supprimés. */
  cashFlowsSince?: string;
  /** PEA : cumul des versements et plafond, si le fournisseur les expose. */
  peaDepositsEur?: number;
  peaCeilingEur?: number;
  /** Date d'ouverture (YYYY-MM-DD), si le fournisseur l'expose : ne remplace jamais une date
   *  déjà saisie sur le compte (antériorité PEA / assurance-vie). */
  openingDate?: string;
}

export interface SyncResult {
  accounts: ExternalAccount[];
  warnings: string[];
}
