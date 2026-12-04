/** Store global persisté (AsyncStorage). Les secrets ne passent JAMAIS ici. */
import { setTheme, type ThemeName } from '@/constants/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { setLocale, setMaskedMoney, todayKey, uid } from './format';
import {
  DEFAULT_WATCHLIST,
  normalizeGeminiModel,
  type GeminiCounselReport,
  type WatchlistEntry,
} from './aiCounsel';
import i18next, { detectDeviceLanguage, type Language } from './i18n';
import { applyAccountMerge, planAccountMerge, type AccountMergePlan } from './accountMerge';
import { accountGain } from './portfolio';
import {
  DEFAULT_CUSTOM_ALLOCATION,
  DEFAULT_FX_RATES,
  DEFAULT_PROJECTION_SETTINGS,
  isRiskProfile,
  sanitizeCustomAllocation,
  type Account,
  type BudgetItem,
  type CashFlow,
  type ChartMode,
  type Connection,
  type CustomAllocation,
  type FxRates,
  type Holding,
  type HousePricePoint,
  type InvestmentOp,
  type Loan,
  type Objective,
  type Period,
  type ProjectionSettings,
  type Property,
  type RiskProfile,
  type SavedProjection,
  type Snapshot,
} from './types';

export interface AppData {
  accounts: Account[];
  holdings: Holding[];
  snapshots: Snapshot[];
  connections: Connection[];
  properties: Property[];
  loans: Loan[];
  objectives: Objective[];
  savedProjections?: SavedProjection[];
  budgetItems?: BudgetItem[];
  cashFlows?: CashFlow[];
  investmentOps?: InvestmentOp[];
  /** Profil de référence de la Diversification et répartition personnalisée (en %). Absents des
   * anciens exports : l'import garde alors le réglage en place. */
  riskProfile?: RiskProfile;
  customAllocation?: CustomAllocation;
}

interface AppState extends AppData {
  hydrated: boolean;

  /** Derniers taux de change connus (1 unité → EUR), persistés pour le hors-ligne. */
  fxRates: FxRates;
  fxUpdatedAt?: string;
  setFxRates: (rates: FxRates) => void;

  /** Indice des prix des logements (base 100 en 2015), rafraîchi en ligne, persisté. */
  houseIndex?: HousePricePoint[];
  houseIndexUpdatedAt?: string;
  setHouseIndex: (points: HousePricePoint[]) => void;

  /** Affichage du patrimoine : net (actifs − dettes) par défaut, ou brut. */
  patrimoineNet: boolean;
  setPatrimoineNet: (v: boolean) => void;

  /** Inclure les biens immobiliers dans le patrimoine total (pas les comptes bancaires immo). Défaut : oui. */
  showRealEstate: boolean;
  setShowRealEstate: (v: boolean) => void;

  /** Visibilité des rubriques Immobilier / Emprunts (onglet Patrimoine) et Diversification / IA
   *  (onglet Analyse). Les noms `show…Tab` datent d'avant le regroupement en 5 onglets ; ils sont
   *  conservés pour ne pas perdre le réglage persisté. Défaut : visibles. */
  showImmobilierTab: boolean;
  setShowImmobilierTab: (v: boolean) => void;
  showEmpruntsTab: boolean;
  setShowEmpruntsTab: (v: boolean) => void;
  showDiversificationTab: boolean;
  setShowDiversificationTab: (v: boolean) => void;
  showAiTab: boolean;
  setShowAiTab: (v: boolean) => void;

  /** Paramètres et état persisté du conseiller IA (InvestCounsel). */
  aiWatchlist: WatchlistEntry[];
  toggleAiWatchlist: (entry: WatchlistEntry) => void;
  aiLastSymbol: string;
  aiLastIsin?: string | null;
  setAiLastSymbol: (symbol: string, isin?: string | null) => void;
  aiModel: string;
  setAiModel: (m: string) => void;
  aiCustomPreprompt?: string;
  setAiCustomPreprompt: (p?: string) => void;
  aiReports: Record<string, GeminiCounselReport>;
  setAiReport: (symbol: string, report: GeminiCounselReport) => void;

  /** Profil de risque déclaratif pour les suggestions de répartition. Défaut : équilibré. */
  riskProfile: RiskProfile;
  setRiskProfile: (p: RiskProfile) => void;
  /** Répartition cible du profil `personnalise`, en % par poche (somme = 100). */
  customAllocation: CustomAllocation;
  setCustomAllocation: (a: CustomAllocation) => void;

  /** Période affichée par défaut à l'ouverture (courbes et +/- value). */
  defaultPeriod: Period;
  setDefaultPeriod: (p: Period) => void;

  /** Mode d'affichage des graphiques historiques ('value' = valeur, 'percent' = performance en %). */
  chartMode: ChartMode;
  setChartMode: (m: ChartMode) => void;

  /** Mode confidentialité : masque tous les montants (seuls les % restent visibles). */
  privacyMode: boolean;
  setPrivacyMode: (v: boolean) => void;

  /** Langue de l'application. */
  language: Language;
  setLanguage: (l: Language) => void;

  /** Thème visuel de l'application ('classique' = bleu-ardoise, 'or' = noir/or). */
  theme: ThemeName;
  setThemePref: (t: ThemeName) => void;

  /** Paramètres de projection patrimoniale future sur la Synthèse. */
  projectionSettings: ProjectionSettings;
  setProjectionSettings: (s: Partial<ProjectionSettings>) => void;

  /** Scénarios de projection sauvegardés par l'utilisateur. */
  savedProjections: SavedProjection[];
  upsertSavedProjection: (p: { name: string; description?: string; settings: ProjectionSettings; id?: string }) => SavedProjection;
  deleteSavedProjection: (id: string) => void;

  upsertAccount: (a: Partial<Account> & { name: string; type: Account['type'] }) => Account;
  deleteAccount: (id: string) => void;
  /** Fusionne un compte manuel dans un compte synchronisé (qui fait foi) et supprime le compte
   *  manuel — voir `accountMerge.ts`. Renvoie le plan appliqué, `undefined` si la paire est invalide. */
  mergeAccounts: (sourceId: string, targetId: string) => AccountMergePlan | undefined;

  upsertProperty: (p: Partial<Property> & { name: string; kind: Property['kind']; purchasePrice: number; purchaseDate: string }) => Property;
  deleteProperty: (id: string) => void;

  upsertLoan: (l: Partial<Loan> & { name: string; principal: number; annualRate: number; termMonths: number; startDate: string }) => Loan;
  deleteLoan: (id: string) => void;

  upsertObjective: (o: Partial<Objective> & { category: Objective['category'] }) => Objective;
  deleteObjective: (id: string) => void;

  /** Budget : flux récurrents (revenus, dépenses, épargne programmée). */
  budgetItems: BudgetItem[];
  upsertBudgetItem: (
    b: Partial<BudgetItem> & Pick<BudgetItem, 'kind' | 'label' | 'amount' | 'frequency' | 'category'>
  ) => BudgetItem;
  deleteBudgetItem: (id: string) => void;
  /** Compter automatiquement les mensualités des prêts de l'app dans les dépenses du budget. Défaut : oui. */
  budgetIncludeLoans: boolean;
  setBudgetIncludeLoans: (v: boolean) => void;

  /** Versements, retraits, dividendes et intérêts constatés (connecteurs). */
  cashFlows: CashFlow[];
  /** Ajoute des flux à un compte ; un flux déjà connu (même `externalId`) est remplacé, pas dupliqué.
   *  Avec `since`, `flows` est l'historique complet depuis ce jour : les flux importés
   *  (porteurs d'un `externalId`) datés d'après et absents de `flows` sont supprimés. */
  /** `since` (et `until`, inclus) : fenêtre que `flows` couvre entièrement — les flux importés de
   *  cette fenêtre absents de `flows` sont supprimés. Sans `until`, la fenêtre est ouverte. */
  mergeCashFlows: (
    accountId: string,
    flows: Omit<CashFlow, 'id' | 'accountId'>[],
    since?: string,
    until?: string
  ) => void;

  /** Journal des opérations des relevés importés (CSV Revolut). */
  investmentOps: InvestmentOp[];
  /**
   * Fusionne les opérations d'un relevé : le fichier fait foi sur sa fenêtre `[from; to]`
   * (horodatages ISO) — les opérations existantes du compte dans cette fenêtre sont remplacées,
   * celles hors fenêtre conservées. Ré-importer le même fichier ou un fichier qui chevauche le
   * précédent ne crée donc jamais de doublon.
   */
  mergeInvestmentOps: (
    accountId: string,
    ops: Omit<InvestmentOp, 'id' | 'accountId'>[],
    window: { from: string; to: string }
  ) => void;

  /** Verrouillage de l'app par biométrie / code de l'appareil. Réglage de l'appareil : non exporté. */
  appLock: boolean;
  setAppLock: (v: boolean) => void;

  upsertHolding: (h: Partial<Holding> & { accountId: string; name: string; quantity: number }) => Holding;
  deleteHolding: (id: string) => void;

  /** Enregistre la valeur d'un compte pour un jour (écrase le snapshot du même jour). */
  recordSnapshot: (accountId: string, value: number, source: Snapshot['source'], date?: string) => void;
  deleteSnapshot: (id: string) => void;
  /** Suppression en lot (effacement d'une zone de courbe). */
  deleteSnapshotsByIds: (ids: string[]) => void;

  /** Efface toutes les données (comptes, historique, biens, connexions) et remet les réglages par défaut. */
  resetAll: () => void;

  upsertConnection: (c: Partial<Connection> & { provider: Connection['provider']; label: string }) => Connection;
  deleteConnection: (id: string) => void;

  importData: (data: AppData) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      accounts: [],
      holdings: [],
      snapshots: [],
      connections: [],
      properties: [],
      loans: [],
      objectives: [],
      hydrated: false,

      fxRates: DEFAULT_FX_RATES,
      fxUpdatedAt: undefined,
      setFxRates: (rates) => set({ fxRates: rates, fxUpdatedAt: new Date().toISOString() }),

      houseIndex: undefined,
      houseIndexUpdatedAt: undefined,
      setHouseIndex: (points) => set({ houseIndex: points, houseIndexUpdatedAt: new Date().toISOString() }),

      patrimoineNet: true,
      setPatrimoineNet: (v) => set({ patrimoineNet: v }),

      showRealEstate: true,
      setShowRealEstate: (v) => set({ showRealEstate: v }),

      showImmobilierTab: true,
      setShowImmobilierTab: (v) => set({ showImmobilierTab: v }),
      showEmpruntsTab: true,
      setShowEmpruntsTab: (v) => set({ showEmpruntsTab: v }),
      showDiversificationTab: true,
      setShowDiversificationTab: (v) => set({ showDiversificationTab: v }),
      showAiTab: true,
      setShowAiTab: (v) => set({ showAiTab: v }),

      aiWatchlist: DEFAULT_WATCHLIST,
      toggleAiWatchlist: (entry) =>
        set((s) => {
          const exists = s.aiWatchlist.some((w) => w.symbol === entry.symbol);
          return {
            aiWatchlist: exists
              ? s.aiWatchlist.filter((w) => w.symbol !== entry.symbol)
              : [entry, ...s.aiWatchlist],
          };
        }),
      aiLastSymbol: 'NVDA',
      aiLastIsin: 'US67066G1040',
      setAiLastSymbol: (symbol, isin) => set({ aiLastSymbol: symbol, aiLastIsin: isin ?? null }),
      aiModel: 'gemini-3.6-flash',
      setAiModel: (m) => set({ aiModel: normalizeGeminiModel(m) }),
      aiCustomPreprompt: undefined,
      setAiCustomPreprompt: (p) => set({ aiCustomPreprompt: p?.trim() ? p : undefined }),
      aiReports: {},
      setAiReport: (symbol, report) =>
        set((s) => ({
          aiReports: { ...s.aiReports, [symbol]: report },
        })),

      riskProfile: 'equilibre',
      setRiskProfile: (p) => set({ riskProfile: p }),
      customAllocation: DEFAULT_CUSTOM_ALLOCATION,
      setCustomAllocation: (a) => set({ customAllocation: a }),

      defaultPeriod: '1A',
      setDefaultPeriod: (p) => set({ defaultPeriod: p }),

      chartMode: 'value',
      setChartMode: (chartMode) => set({ chartMode }),

      privacyMode: false,
      setPrivacyMode: (v) => set({ privacyMode: v }),

      language: detectDeviceLanguage(),
      setLanguage: (l) => set({ language: l }),

      theme: 'or',
      setThemePref: (t) => set({ theme: t }),

      projectionSettings: DEFAULT_PROJECTION_SETTINGS,
      setProjectionSettings: (s) =>
        set((prev) => ({ projectionSettings: { ...prev.projectionSettings, ...s } })),

      savedProjections: [],
      upsertSavedProjection: (p) => {
        const existing = p.id ? get().savedProjections.find((x) => x.id === p.id) : undefined;
        const now = new Date().toISOString();
        const saved: SavedProjection = {
          id: existing?.id ?? p.id ?? uid(),
          name: p.name.trim(),
          description: p.description?.trim() ? p.description.trim() : undefined,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          settings: p.settings,
        };
        set((s) => ({
          savedProjections: existing
            ? s.savedProjections.map((x) => (x.id === saved.id ? saved : x))
            : [saved, ...s.savedProjections],
        }));
        return saved;
      },

      deleteSavedProjection: (id) =>
        set((s) => ({
          savedProjections: s.savedProjections.filter((x) => x.id !== id),
        })),

      upsertAccount: (a) => {
        const existing = a.id ? get().accounts.find((x) => x.id === a.id) : undefined;
        const account: Account = {
          createdAt: new Date().toISOString(),
          ...existing,
          ...a,
          id: existing?.id ?? a.id ?? uid(),
        } as Account;
        set((s) => ({
          accounts: existing
            ? s.accounts.map((x) => (x.id === account.id ? account : x))
            : [...s.accounts, account],
        }));
        return account;
      },

      deleteAccount: (id) =>
        set((s) => ({
          accounts: s.accounts.filter((a) => a.id !== id),
          holdings: s.holdings.filter((h) => h.accountId !== id),
          snapshots: s.snapshots.filter((sn) => sn.accountId !== id),
          cashFlows: s.cashFlows.filter((f) => f.accountId !== id),
          investmentOps: s.investmentOps.filter((o) => o.accountId !== id),
        })),

      mergeAccounts: (sourceId, targetId) => {
        const plan = planAccountMerge(get(), sourceId, targetId);
        if (plan) set((s) => applyAccountMerge(s, plan));
        return plan;
      },

      upsertProperty: (p) => {
        const existing = p.id ? get().properties.find((x) => x.id === p.id) : undefined;
        const property: Property = {
          valuationMode: 'index',
          createdAt: new Date().toISOString(),
          ...existing,
          ...p,
          id: existing?.id ?? p.id ?? uid(),
        } as Property;
        set((s) => ({
          properties: existing
            ? s.properties.map((x) => (x.id === property.id ? property : x))
            : [...s.properties, property],
        }));
        return property;
      },

      deleteProperty: (id) =>
        set((s) => ({
          properties: s.properties.filter((p) => p.id !== id),
          loans: s.loans.filter((l) => l.propertyId !== id),
        })),

      upsertLoan: (l) => {
        const existing = l.id ? get().loans.find((x) => x.id === l.id) : undefined;
        const loan: Loan = {
          createdAt: new Date().toISOString(),
          ...existing,
          ...l,
          id: existing?.id ?? l.id ?? uid(),
        } as Loan;
        set((s) => ({
          loans: existing
            ? s.loans.map((x) => (x.id === loan.id ? loan : x))
            : [...s.loans, loan],
        }));
        return loan;
      },

      deleteLoan: (id) => set((s) => ({ loans: s.loans.filter((l) => l.id !== id) })),

      upsertObjective: (o) => {
        const existing = o.id ? get().objectives.find((x) => x.id === o.id) : undefined;
        const objective: Objective = {
          createdAt: new Date().toISOString(),
          ...existing,
          ...o,
          id: existing?.id ?? o.id ?? uid(),
        } as Objective;
        set((s) => ({
          objectives: existing
            ? s.objectives.map((x) => (x.id === objective.id ? objective : x))
            : [...s.objectives, objective],
        }));
        return objective;
      },

      deleteObjective: (id) => set((s) => ({ objectives: s.objectives.filter((o) => o.id !== id) })),

      budgetItems: [],
      upsertBudgetItem: (b) => {
        const existing = b.id ? get().budgetItems.find((x) => x.id === b.id) : undefined;
        const item: BudgetItem = {
          createdAt: new Date().toISOString(),
          ...existing,
          ...b,
          id: existing?.id ?? b.id ?? uid(),
        };
        set((s) => ({
          budgetItems: existing
            ? s.budgetItems.map((x) => (x.id === item.id ? item : x))
            : [...s.budgetItems, item],
        }));
        return item;
      },
      deleteBudgetItem: (id) => set((s) => ({ budgetItems: s.budgetItems.filter((b) => b.id !== id) })),
      budgetIncludeLoans: true,
      setBudgetIncludeLoans: (v) => set({ budgetIncludeLoans: v }),

      cashFlows: [],
      mergeCashFlows: (accountId, flows, since, until) =>
        set((s) => {
          const incoming = new Set(flows.map((f) => f.externalId).filter(Boolean));
          const kept = s.cashFlows.filter(
            (f) =>
              !(
                f.accountId === accountId &&
                f.externalId &&
                (incoming.has(f.externalId) ||
                  (since !== undefined && f.date >= since && (until === undefined || f.date <= until)))
              )
          );
          return { cashFlows: [...kept, ...flows.map((f) => ({ ...f, id: uid(), accountId }))] };
        }),

      investmentOps: [],
      mergeInvestmentOps: (accountId, ops, window) =>
        set((s) => {
          const incoming = new Set(ops.map((o) => o.externalId));
          const kept = s.investmentOps.filter(
            (o) =>
              o.accountId !== accountId ||
              !(incoming.has(o.externalId) || (o.timestamp >= window.from && o.timestamp <= window.to))
          );
          return { investmentOps: [...kept, ...ops.map((o) => ({ ...o, id: uid(), accountId }))] };
        }),

      appLock: false,
      setAppLock: (v) => set({ appLock: v }),

      upsertHolding: (h) => {
        const existing = h.id ? get().holdings.find((x) => x.id === h.id) : undefined;
        const holding: Holding = {
          priceSource: 'manual',
          ...existing,
          ...h,
          id: existing?.id ?? h.id ?? uid(),
        } as Holding;
        set((s) => ({
          holdings: existing
            ? s.holdings.map((x) => (x.id === holding.id ? holding : x))
            : [...s.holdings, holding],
        }));
        return holding;
      },

      deleteHolding: (id) => set((s) => ({ holdings: s.holdings.filter((h) => h.id !== id) })),

      recordSnapshot: (accountId, value, source, date) => {
        const day = date ?? todayKey();
        set((s) => {
          const others = s.snapshots.filter((sn) => !(sn.accountId === accountId && sn.date === day));
          const snapshot: Snapshot = { id: uid(), accountId, date: day, value, source };
          // +/- value latente du jour (lignes avec PRU) pour la vue « Performance (%) ».
          // Seulement pour aujourd'hui : les lignes en mémoire décrivent le présent, pas une date passée.
          const account = s.accounts.find((a) => a.id === accountId);
          const gain = account && day === todayKey() ? accountGain(account, s.holdings, s.fxRates) : undefined;
          if (gain) {
            snapshot.gain = gain.abs;
            snapshot.cost = gain.cost;
          }
          return { snapshots: [...others, snapshot] };
        });
      },

      deleteSnapshot: (id) => set((s) => ({ snapshots: s.snapshots.filter((sn) => sn.id !== id) })),

      deleteSnapshotsByIds: (ids) =>
        set((s) => {
          const drop = new Set(ids);
          return { snapshots: s.snapshots.filter((sn) => !drop.has(sn.id)) };
        }),

      resetAll: () =>
        set({
          accounts: [],
          holdings: [],
          snapshots: [],
          connections: [],
          properties: [],
          loans: [],
          objectives: [],
          savedProjections: [],
          budgetItems: [],
          cashFlows: [],
          investmentOps: [],
          appLock: false,
          budgetIncludeLoans: true,
          patrimoineNet: true,
          showRealEstate: true,
          showImmobilierTab: true,
          showEmpruntsTab: true,
          showDiversificationTab: true,
          showAiTab: true,
          aiWatchlist: DEFAULT_WATCHLIST,
          aiLastSymbol: 'NVDA',
          aiLastIsin: 'US67066G1040',
          aiModel: 'gemini-3.6-flash',
          aiCustomPreprompt: undefined,
          aiReports: {},
          riskProfile: 'equilibre',
          customAllocation: DEFAULT_CUSTOM_ALLOCATION,
          defaultPeriod: '1A',
          chartMode: 'value',
          privacyMode: false,
          language: detectDeviceLanguage(),
          theme: 'or',
        }),

      upsertConnection: (c) => {
        const existing = c.id ? get().connections.find((x) => x.id === c.id) : undefined;
        const conn: Connection = {
          createdAt: new Date().toISOString(),
          ...existing,
          ...c,
          id: existing?.id ?? c.id ?? uid(),
        } as Connection;
        set((s) => ({
          connections: existing
            ? s.connections.map((x) => (x.id === conn.id ? conn : x))
            : [...s.connections, conn],
        }));
        return conn;
      },

      deleteConnection: (id) =>
        set((s) => ({
          connections: s.connections.filter((c) => c.id !== id),
          // Les comptes liés redeviennent des comptes manuels, l'historique est conservé.
          accounts: s.accounts.map((a) =>
            a.connectionId === id ? { ...a, connectionId: undefined, externalId: undefined } : a
          ),
        })),

      // Rétro-compatible : les exports antérieurs n'ont ni currency ni immobilier (absent = défaut).
      importData: (data) => {
        const customAllocation = sanitizeCustomAllocation(data.customAllocation);
        set({
          accounts: data.accounts ?? [],
          holdings: data.holdings ?? [],
          snapshots: data.snapshots ?? [],
          connections: data.connections ?? [],
          properties: data.properties ?? [],
          loans: data.loans ?? [],
          objectives: data.objectives ?? [],
          savedProjections: data.savedProjections ?? [],
          budgetItems: data.budgetItems ?? [],
          cashFlows: data.cashFlows ?? [],
          investmentOps: data.investmentOps ?? [],
          // Réglages : une valeur invalide ou absente (ancien export) ne remplace pas l'actuelle.
          ...(isRiskProfile(data.riskProfile) ? { riskProfile: data.riskProfile } : {}),
          ...(customAllocation ? { customAllocation } : {}),
        });
      },
    }),
    {
      name: 'patrimoine.data',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        accounts: s.accounts,
        holdings: s.holdings,
        snapshots: s.snapshots,
        connections: s.connections,
        properties: s.properties,
        loans: s.loans,
        objectives: s.objectives,
        fxRates: s.fxRates,
        fxUpdatedAt: s.fxUpdatedAt,
        houseIndex: s.houseIndex,
        houseIndexUpdatedAt: s.houseIndexUpdatedAt,
        patrimoineNet: s.patrimoineNet,
        showRealEstate: s.showRealEstate,
        showImmobilierTab: s.showImmobilierTab,
        showEmpruntsTab: s.showEmpruntsTab,
        showDiversificationTab: s.showDiversificationTab,
        showAiTab: s.showAiTab,
        aiWatchlist: s.aiWatchlist,
        aiLastSymbol: s.aiLastSymbol,
        aiLastIsin: s.aiLastIsin,
        aiModel: s.aiModel,
        aiCustomPreprompt: s.aiCustomPreprompt,
        aiReports: s.aiReports,
        riskProfile: s.riskProfile,
        customAllocation: s.customAllocation,
        defaultPeriod: s.defaultPeriod,
        chartMode: s.chartMode,
        privacyMode: s.privacyMode,
        language: s.language,
        theme: s.theme,
        projectionSettings: s.projectionSettings,
        savedProjections: s.savedProjections,
        budgetItems: s.budgetItems,
        budgetIncludeLoans: s.budgetIncludeLoans,
        cashFlows: s.cashFlows,
        investmentOps: s.investmentOps,
        appLock: s.appLock,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) state.hydrated = true;
        useStore.setState({ hydrated: true });
      },
    }
  )
);

// Tient le masquage des montants (format.ts) synchronisé avec le mode
// confidentialité, réhydratation comprise.
useStore.subscribe((s) => setMaskedMoney(s.privacyMode));

const localeMap: Record<Language, string> = { fr: 'fr-FR', en: 'en-GB', de: 'de-DE' };
useStore.subscribe((s) => {
  i18next.changeLanguage(s.language);
  setLocale(localeMap[s.language]);
});

// Tient la palette de couleurs (theme.ts) synchronisée avec le choix de thème,
// réhydratation comprise.
useStore.subscribe((s) => setTheme(s.theme));

export function exportData(): AppData {
  const {
    accounts, holdings, snapshots, connections, properties, loans, objectives, savedProjections, budgetItems, cashFlows,
    investmentOps, riskProfile, customAllocation,
  } = useStore.getState();
  return {
    accounts, holdings, snapshots, connections, properties, loans, objectives, savedProjections, budgetItems, cashFlows,
    investmentOps, riskProfile, customAllocation,
  };
}
