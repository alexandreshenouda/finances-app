<p align="center">
  <img src="assets/images/icon.png" width="88" alt="" />
</p>

<h1 align="center">Finances</h1>
<p align="center">
  Suivi de patrimoine personnel — comptes, bourse, crypto, immobilier et crédits.<br/>
  <b>React Native (Expo)</b>, un seul codebase pour Android, iOS, Web et Windows. Sans backend.
</p>

<p align="center">
  <img alt="Plateformes" src="https://img.shields.io/badge/plateformes-Android%20%7C%20iOS%20%7C%20Web%20%7C%20Windows-5B8DEF">
  <img alt="Expo SDK" src="https://img.shields.io/badge/Expo%20SDK-58-000020?logo=expo&logoColor=white">
  <img alt="Licence" src="https://img.shields.io/badge/licence-MIT-34D399">
  <img alt="Backend" src="https://img.shields.io/badge/backend-aucun%2C%20100%25%20local-16233D">
  <a href="https://github.com/alexandreshenouda/finances-app/actions/workflows/tests.yml?query=branch%3Amain"><img alt="Tests" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Falexandreshenouda%2Ffinances-app%2Fbadges%2Ftests.json"></a>
  <a href="#tests"><img alt="Couverture" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Falexandreshenouda%2Ffinances-app%2Fbadges%2Fcoverage.json"></a>
</p>

Toutes les données et tous les identifiants restent sur l'appareil : pas de compte, pas de
serveur, pas de tracking. Les comptes se remplissent à la main ou se synchronisent depuis
quelques sources publiques (Binance, Kraken, banques françaises via Enable Banking, Trade
Republic) — voir [Pourquoi certaines choses sont comme elles sont](#pourquoi-certaines-choses-sont-comme-elles-sont)
pour le détail des contraintes.

## Aperçu

Captures sur un Pixel 10 (Android), avec le [jeu de données de démonstration](#données-de-démonstration)
fictif. Thème **Or** (par défaut) :

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/synthese.png" width="230" alt="Synthèse : patrimoine net, courbe sur un an et répartition"><br/>
      <sub>Synthèse</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/objectifs.png" width="230" alt="Objectifs : épargne de précaution, projet à court terme, indépendance financière"><br/>
      <sub>Objectifs</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/comptes.png" width="230" alt="Rubrique Comptes : comptes groupés par type avec leur plus-value"><br/>
      <sub>Comptes</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/compte-detail.png" width="230" alt="Détail d'un PEA : courbe, plus-value latente et lignes"><br/>
      <sub>Détail d'un compte</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/immobilier.png" width="230" alt="Détail d'un bien : estimation DVF locale, historique projeté par l'indice INSEE"><br/>
      <sub>Immobilier</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/emprunts.png" width="230" alt="Rubrique Emprunts : capital restant dû, mensualités et amortissement"><br/>
      <sub>Emprunts</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/budget.png" width="230" alt="Budget : capacité d'épargne et répartition des revenus"><br/>
      <sub>Budget</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/diversification.png" width="230" alt="Analyse : suggestions de diversification, frais, fiscalité et budget"><br/>
      <sub>Conseils</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/or/ia.png" width="230" alt="Analyse IA : cours, moyennes mobiles et indicateurs techniques d'un titre"><br/>
      <sub>Analyse IA</sub>
    </td>
  </tr>
</table>

<details>
<summary><b>Les mêmes écrans en thème Classique</b> (bleu-ardoise, Paramètres → Affichage)</summary>
<br/>

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/synthese.png" width="230" alt="Synthèse : patrimoine net, courbe sur un an et répartition"><br/>
      <sub>Synthèse</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/objectifs.png" width="230" alt="Objectifs : épargne de précaution, projet à court terme, indépendance financière"><br/>
      <sub>Objectifs</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/comptes.png" width="230" alt="Rubrique Comptes : comptes groupés par type avec leur plus-value"><br/>
      <sub>Comptes</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/compte-detail.png" width="230" alt="Détail d'un PEA : courbe, plus-value latente et lignes"><br/>
      <sub>Détail d'un compte</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/immobilier.png" width="230" alt="Détail d'un bien : estimation DVF locale, historique projeté par l'indice INSEE"><br/>
      <sub>Immobilier</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/emprunts.png" width="230" alt="Rubrique Emprunts : capital restant dû, mensualités et amortissement"><br/>
      <sub>Emprunts</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/budget.png" width="230" alt="Budget : capacité d'épargne et répartition des revenus"><br/>
      <sub>Budget</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/diversification.png" width="230" alt="Analyse : suggestions de diversification, frais, fiscalité et budget"><br/>
      <sub>Conseils</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/classique/ia.png" width="230" alt="Analyse IA : cours, moyennes mobiles et indicateurs techniques d'un titre"><br/>
      <sub>Analyse IA</sub>
    </td>
  </tr>
</table>

</details>

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Lancer l'app](#lancer-lapp)
- [Tests](#tests)
- [Windows (application de bureau)](#windows-application-de-bureau)
- [Build Android automatisé (GitHub Actions)](#build-android-automatisé-github-actions)
- [Configurer les synchronisations](#configurer-les-synchronisations)
- [Architecture](#architecture)
- [Pourquoi certaines choses sont comme elles sont](#pourquoi-certaines-choses-sont-comme-elles-sont)
- [Avertissement](#avertissement)

## Fonctionnalités

**Navigation : 5 onglets**
- **Synthèse** · **Patrimoine** (rubriques *Comptes*, *Immobilier*, *Emprunts*) · **Budget**
  (rubriques *Vue d'ensemble*, *Flux*, *Postes*) ·
  **Analyse** (rubriques *Diversification*, *IA*) · **Paramètres**. Les rubriques d'un onglet se
  choisissent par des puces en haut de l'écran ; Immobilier, Emprunts, Diversification et IA
  restent masquables dans **Paramètres → Affichage**.
- **Rafraîchir** les cours et synchronisations : icône dans l'en-tête de la Synthèse (à côté de
  l'œil), ou tirer vers le bas sur mobile. La confirmation s'efface seule, un avertissement reste.
- **États vides guidés** : une rubrique sans donnée affiche une icône, une explication et le
  bouton d'ajout correspondant.

**Budget & capacité d'épargne**
- **Entrées / sorties récurrentes** : saisie des revenus, des dépenses (marquées *vitales* ou non)
  et des **versements d'épargne programmés**, par catégorie, en mensuel, trimestriel ou annuel
  (tout est ramené au mois). Les **mensualités des prêts** de la rubrique Emprunts sont comptées
  automatiquement (désactivable).
- **Capacité d'épargne** (revenus − dépenses), taux d'épargne, reste non affecté après l'épargne
  programmée, répartition des revenus et dépenses par poste.
- **Épargne théorique vs épargne réelle** : la capacité est comparée à la variation moyenne
  constatée de vos comptes sur 3 mois, 6 mois ou 1 an (performance des marchés incluse), avec
  une lecture de l'écart.
- **Repère 50 / 30 / 20** (besoins / envies / épargne) et **effort mensuel demandé par vos
  objectifs datés** rapporté à votre capacité.
- **Graphes de répartition des dépenses** (anneau) : vital / envies ou par catégorie.
- **Diagramme de flux** (rubrique *Flux*, diagramme de Sankey) : les revenus convergent vers le
  budget puis se répartissent en dépenses vitales, autres dépenses, épargne programmée et reste
  non affecté, détaillés par catégorie ou poste par poste. Toucher un bloc isole ses flux et
  affiche son montant et sa part des revenus ; un budget déficitaire fait apparaître un flux
  « Déficit ». Plus large que l'écran d'un téléphone, le diagramme défile horizontalement.
- **Postes repliables** : revenus, dépenses et épargne se replient, avec un affichage en liste
  ou groupé par catégorie (sous-total par catégorie, elle-même repliable).
- **Conseils budget** intégrés aux autres recommandations (rubrique Diversification, filtre
  « Budget », et bas de la rubrique Vue d'ensemble du Budget) : budget déficitaire, taux d'épargne faible ou bon,
  dépenses vitales ou non vitales trop lourdes, taux d'effort des crédits (repère HCSF 35 %),
  épargne programmée supérieure à la capacité ou capacité non programmée, épargne réelle
  inférieure au budget, objectifs hors de portée, épargne de précaution à réaligner.
- Les dépenses vitales et revenus du budget peuvent être **repris en un tap** dans l'objectif
  « Épargne de précaution ».

**Vue d'ensemble**
- **Patrimoine net ou brut** : la synthèse totalise comptes + immobilier, avec un basculement
  **Net** (actifs − crédits) / **Brut**, et une case pour **inclure ou non les biens immobiliers**
  dans le total (les comptes bancaires de type immobilier, eux, sont toujours comptés).
- **Courbes de suivi** du patrimoine total et de chaque compte sur 1J / 1S / 1M / 3M / 6M / 1A /
  YTD / Max — les 5 échelles courantes en puces, les autres dans un menu déroulant (inspection au
  doigt, variation absolue et en %). En mode Valeur, l'infobulle du point touché affiche le solde
  et sa **variation depuis le début de la période** (en € et en %).
- **Mode Valeur ou Performance (%)** : basculement direct sur tous les graphiques historiques
  (Synthèse, comptes, biens immobiliers) et configurable dans **Paramètres → Affichage** entre
  la valeur absolue en devise et la performance en %. Sur la Synthèse et les comptes, la vue
  Performance trace la **+/- value latente** (Σ +/- value / Σ prix de revient des lignes ayant un
  PRU, hors liquidités et immobilier) : un **versement ou un retrait ne fait pas bouger la
  courbe**, contrairement à l'évolution du solde, et 0 % = prix de revient. Une pastille (Synthèse
  et fiche compte) affiche alors la +/- value latente actuelle, **dès qu'elle est calculable** —
  y compris quand la courbe ne peut pas encore la tracer. Cet historique est enregistré avec chaque
  snapshot à partir de cette version : tant qu'il ne couvre pas au moins deux points de la
  période (compte connecté récemment, compte sans PRU, et pour les biens immobiliers), la courbe retombe sur
  l'**évolution du solde**, partant de 0 % au premier jour de la période — une note sous le
  graphique indique la base utilisée. Dans tous les cas la **ligne repère 0 % en pointillés est
  toujours visible**, l'aire est ancrée dessus, et la courbe prend la **couleur du thème
  au-dessus de 0 %** et le **rouge en dessous**. L'infobulle rappelle le montant en devise
  correspondant au point survolé (la +/- value latente en vue +/- value).
- **Répartition du patrimoine** par type de compte, en **barre empilée ou camembert**.
- **Épargne de précaution suggérée** : l'objectif « Épargne de précaution » se définit à partir
  des **dépenses vitales mensuelles** (loyer/crédit, alimentation, énergie, assurances, transport)
  et, en option, des **revenus nets mensuels** du foyer. Un **montant suggéré** s'affiche en direct :
  dépenses vitales × une durée qui s'allonge avec leur poids dans les revenus (< 50 % → 3 mois,
  50–70 % → 4, 70–85 % → 5, ≥ 85 % → 6 ; 3 mois si les revenus ne sont pas renseignés), avec la
  marge mensuelle restante et un bouton pour **appliquer la suggestion** à la durée de sécurité.
- **Projection patrimoniale future** : section interactive en dessous des objectifs permettant de simuler l'évolution prévisionnelle du patrimoine à 3, 5, 10, 15, 20 ou 30 ans :
  - **Visualisation Brute ou Nette** : prise en compte de l'**amortissement réel des crédits** mois par mois (les dettes diminuent selon leurs échéanciers jusqu'à extinction complète) ;
  - **Inclusion / exclusion de l'immobilier** au choix ;
  - **Rendement personnalisable ou historique** : choix d'un taux annuel libre (ex: 5 %) ou calcul automatique du taux de croissance géométrique annualisé (CAGR) sur votre historique réel (1M, 3M, 6M, 1A, MAX) ;
  - **Options avancées** : épargne mensuelle programmée, frais annuels de gestion avec calcul de leur impact cumulé, et ajustement à l'inflation pour visualiser en euros constants ;
  - **Décomposition à terme & Objectifs** : ventilation du capital projeté (apport initial, versements, gains générés, capital désendetté, frais) et estimation automatique de la date d'atteinte de vos objectifs d'épargne non encore atteints (calcul cohérent avec les poches financières, exclusion des biens physiques) ;
  - **Scénarios sauvegardés multiples** : enregistrement de vos simulations personnalisées avec nom et description, rechargeables en un clic et incluses dans l'export JSON.

**Comptes & placements**
- **Comptes classés par type** : compte courant, livret, PEA, CTO, assurance vie, PER, crypto,
  immobilier, autre.
- **Lignes / fonds par compte** : quantité, cours, valeur, plus/moins-value vs PRU, frais.
- **Plus/moins-value latente par compte** : agrégée sur les lignes à PRU connu, affichée dans la
  liste des comptes et sur le détail (en € et en %, convertie en EUR pour les comptes multi-devises).
- **Frais** : frais d'entrée, de gestion, droits de garde par compte ; frais courants par fonds.
- **Ajout manuel** de comptes et de lignes quand la synchro est impossible (cas notamment des
  PEA / CTO / assurances vie, non couverts par les API bancaires).
- **Fusion d'un compte manuel dans un compte synchronisé** (détail du compte → « Fusionner avec un
  autre compte ») : quand on passe de la saisie à la main à la synchro, l'historique du compte
  manuel est rattaché au compte synchronisé, puis le compte manuel est supprimé. Le compte
  synchronisé fait foi : ses valeurs, flux, nom, type, solde et lignes sont conservés ; seuls
  l'historique antérieur à sa première valeur et les champs qu'il n'a pas (établissement, date
  d'ouverture, quote-part, frais, cumul des versements PEA) viennent du compte manuel. Un aperçu
  détaille ce qui est repris ou écarté avant confirmation.
- **Cours automatiques** pour valoriser les lignes manuelles : actions / ETF / fonds cotés via
  Yahoo Finance (ticker, ex. `WPEA.PA`, conversion en € automatique) ; crypto via CoinGecko
  (id, ex. `bitcoin`).
- **Scraping JustETF automatique** : récupération en direct de la composition réelle des ETFs
  (ventilation multi-pays look-through, ventilation sectorielle, top 10 des positions pondérées,
  frais de gestion TER) et des actions individuelles (pays, secteur) par simple saisie de l'ISIN.

**Analyse de titres & Conseiller IA (InvestCounsel)**
- **Rubrique IA dédiée (onglet Analyse) & accès direct depuis vos lignes détenues** : cliquez sur n'importe quelle ligne détenue dans un compte pour ouvrir sa fiche complète (`holding-detail`) intégrant l'analyse **InvestCounsel AI**, ou ouvrez directement la rubrique **IA** pour rechercher et analyser tout ticker ou code ISIN mondial (actions, ETF, fonds) :
  - **Recherche universelle Ticker & ISIN** : résolution automatique des codes ISIN (ex. `FR0000121014`, `IE00B4L5Y983`), watchlist personnalisable et accès en un clic à toutes les lignes détenues en portefeuille ;
  - **Graphique interactif multi-échelle & Cône de projection 12M** : historique `1D`, `1W`, `1M`, `1Y`, `5Y` avec moyennes mobiles (`SMA 20`, `SMA 50`, `SMA 200`, `EMA 20`) et cône statistique log-normal à 12 mois (scénarios *Bear*, *Base*, *Bull* + cibles Gemini) ;
  - **Estimation du cours futur, un horizon à la fois** : les tuiles d'horizon (`3M` / `6M` / `12M` en cône Quant, `3M` / `12M` / `3Y` en cibles Gemini) sont cliquables ; la tuile sélectionnée (3M par défaut) est surlignée et le graphique trace uniquement le cône *Bear* / *Base* / *Bull* de cet horizon depuis le cours du jour, pour que les cibles des différents horizons ne se superposent plus ;
  - **Score algorithmique 7 facteurs (0–100) & Télémétrie technique** : tendance séculaire (`SMA 200`), alignement `SMA 50/200` (*Golden/Death Cross*), momentum court terme (`EMA 20`), `RSI(14)`, impulsion `MACD(12,26,9)`, positionnement dans le canal 52 semaines, tonalité des actualités, volatilité annualisée, *max drawdown*, `ATR(14)`, ratio de Sharpe et pivots `S1/S2/R1/R2` ;
  - **Comité d'investissement IA Gemini** : génération d'une revue institutionnelle complète (verdict, score de conviction, valeur intrinsèque *Low/Fair/High*, multiples de valorisation actuels vs moyenne historique 5 ans, radar 6 facteurs, risques géopolitiques & chaînes d'approvisionnement, catalyseurs, plan de trading entrée/stop-loss/take-profit et rapport Markdown en 8 sections). La clé API Gemini est configurée depuis **Paramètres → Intelligence Artificielle (Gemini)** (ou **Paramètres → Connexions**) et stockée chiffrée sur l'appareil dans `expo-secure-store` (`src/lib/secure.ts`, au même titre que les clés Binance, Kraken et Trade Republic).

**Diversification & Conseils patrimoniaux**
- **Suggestions interactives enrichies** : cartes au format triptyque conforme à la réglementation AMF (non-CIF) comprenant :
  - **Constat factuel & chiffré** personnalisé sur vos données ;
  - **Pourquoi c'est important** (explication pédagogique du risque, volatilité, corrélation, fiscalité ou frais) ;
  - **Piste d'action recommandée** (méthodologie générale, rééquilibrage par les flux, prise de date).
- **Date d'ouverture fiscale des comptes** : saisie de la date d'ouverture (`Account.openingDate`) et calcul dynamique de l'ancienneté (affichée dans le détail du compte).
- **Suivi fiscal PEA & Assurance-Vie** :
  - **PEA** : règle des 5 ans (compte à rebours avant exonération d'impôt sur le revenu, retraits partiels autorisés sans clôture après 5 ans, suivi de l'approche du plafond des versements de 150 000 €).
  - **Assurance-Vie** : règle des 8 ans (compte à rebours avant déblocage de l'abattement annuel de 4 600 € / 9 200 € sur les plus-values, surveillance des frais d'enveloppe et de versement).
- **Détection des faux doublons d'ETF (*Look-through overlap*)** : analyse croisée des 10 premières positions sous-jacentes extraites de JustETF pour détecter la concentration réelle et invisible sur les méga-capitalisations (ex: Apple, Microsoft, Nvidia présents dans plusieurs ETF indiciels).
- **Audit des frais de gestion (*Fee drag*)** : calcul des frais annuels moyens pondérés (TER des fonds + frais de gestion des comptes) et alerte pédagogique sur l'impact de capitalisation négative des fonds onéreux (> 1,2 %).
- **Trésorerie dormante & Adéquation aux objectifs** : détection des liquidités excédentaires sur compte courant à transférer vers des livrets garantis (Livret A, LDDS), et contrôle de l'adéquation entre l'échéance des projets court/long terme et la volatilité des actifs.
- **Épargne de précaution** : invitation à la définir si elle manque, alerte si les dépenses vitales dépassent les revenus, comparaison de la durée choisie avec la durée suggérée (cible trop faible ou très prudente), et suivi du matelas réel (livrets + comptes courants) : insuffisant, en cours de constitution — avec un **plan chiffré** (la moitié de la marge mensuelle après dépenses vitales, et le délai pour atteindre la cible) quand les revenus sont connus — ou excédentaire.
- **Rééquilibrage par les flux entrants (*Cash-flow rebalancing*)** : recommandation de rééquilibrer par l'orientation des futurs versements réguliers (DCA) plutôt que par des arbitrages imposables.
- **Diversification sectorielle & géographique** : rubrique de l'onglet **Analyse** comparant votre patrimoine à un profil de référence (Prudent, Équilibré, Dynamique, ou **Personnalisé** : vous saisissez votre propre répartition cible entre liquidités, fonds euro / PER, actions & marchés et cryptoactifs, qui doit totaliser 100 %) et alertant sur les concentrations excessives.
- **Classification multi-sources** : JustETF (scraping temps réel pour ETFs UCITS et actions) → Yahoo Finance (secteur actions) → table locale de repli (`referenceEtfs.ts`).

**Immobilier & crédits**
- **Immobilier** : rubrique de l'onglet **Patrimoine** pour les biens physiques (appartement, maison, terrain…) —
  - **valeur estimée** réévaluée automatiquement via un indice national des prix des logements
    (INSEE, embarqué pour un fonctionnement hors-ligne), avec surcharge manuelle possible ;
  - **plus-value latente** (valeur − prix de revient), en € et en % ;
  - **quote-part détenue** (SCI / indivision) sur un bien ou un compte immobilier : le montant
    complet reste affiché, mais seule votre part est comptée dans le patrimoine.
- **Emprunts** : rubrique de l'onglet **Patrimoine** regroupant tous les prêts — crédits immobiliers (toujours
  rattachables à un bien) et **prêts conso** (sans rattachement), créables et modifiables
  depuis la rubrique ; les prêts conso sont déduits du patrimoine net. Échéancier d'amortissement
  calculé (mensualité, capital restant dû, coût total, temps restant), en mensualités
  **constantes** ou **échelonnées par paliers** (différé total/partiel géré), avec courbe du
  capital restant dû.

**Synchronisation automatique**
- **Binance** et **Kraken** : clé API *lecture seule*, valorisation EUR via les cours de l'exchange.
- **Banques via Enable Banking** (DSP2) : soldes des comptes de paiement — banques françaises,
  et **Revolut** via la Lituanie (sélecteur de pays).
- **Trade Republic** : API *non officielle* (login téléphone/PIN + 2FA), liquidités + positions
  valorisées en EUR. Android uniquement, à utiliser en connaissance de cause (voir plus bas).
  L'écran de connexion affiche un indicateur d'attente pour chaque étape (connexion, approbation
  dans l'app TR, récupération du portefeuille) jusqu'au message de fin de synchro.
- **Fortuneo** : API *non officielle* (celle de l'espace client web), dans **Paramètres →
  Connexions → « Fortuneo (SMS) »**. Identifiant + mot de passe, puis le **code SMS** que Fortuneo
  envoie à chaque connexion ; on choisit ensuite les comptes à suivre. Remontent : comptes courants
  et livrets (soldes), **assurance-vie / PER** (unités de compte avec ISIN, parts et PRU ; fonds
  euros en liquidités) et **PEA / compte-titres** (positions avec PRU, compte espèces rattaché).
  Les titres cotés suivent ensuite les cours Yahoo entre deux connexions. Si une connexion Enable
  Banking couvre déjà vos comptes Fortuneo, courant et livrets sont décochés par défaut (pas de
  doublon). Android uniquement ; pas de synchro silencieuse. Connexion (SMS compris), comptes
  courants et livrets sont vérifiés sur un compte réel ; l'assurance-vie et les positions PEA/CTO
  ne le sont pas encore : `node tools/fortuneo-probe.mjs` (sur votre compte, saisie masquée,
  n'affiche que la structure des réponses) sert à les confirmer. Quand Fortuneo refuse une requête,
  le message d'erreur et le journal de debug donnent la raison renvoyée par le serveur.
- **BoursoBank** : connecteur *non officiel* qui rejoue le site client (identifiant + mot de passe
  tapé sur le clavier virtuel, validation dans l'app BoursoBank quand elle est demandée — nouvel
  appareil ou nouvelle adresse IP). Importe comptes courants et livrets (soldes), **compte-titres
  et PEA avec leurs positions** (ISIN, quantité, cours, PRU) et leurs espèces ; pour un PEA, le
  cumul des versements alimente le plafond, et la date d'ouverture est reprise si elle n'est pas
  déjà saisie. Avant l'import, on choisit les comptes à importer : ceux déjà suivis via Enable
  Banking sont pré-décochés pour ne pas être comptés deux fois (choix retenu). Le mot de passe
  n'est mémorisé (chiffré) que sur demande. Android / iOS uniquement, et seulement avec un build
  contenant le module natif `modules/native-cookies` (voir plus bas).
- **Revolut Invest (import CSV)** : Revolut n'a pas d'API pour ses comptes-titres. Dans
  **Paramètres → Connexions → « Revolut Invest (import du relevé CSV) »**, importez le relevé de
  compte exporté depuis l'app Revolut (*Investir → Plus → Documents → Actions → Relevé de compte
  → CSV → Depuis le début*). Positions et PRU (en €, au taux de change de chaque achat),
  liquidités, versements, retraits et dividendes en sont recalculés ; les cours suivent ensuite
  Yahoo. **Ré-importer ne crée jamais de doublon** : un relevé remplace les opérations déjà
  importées sur sa période et garde les autres, donc on peut ré-importer le même fichier, un
  relevé plus récent ou une période qui chevauche la précédente. Un aperçu (opérations nouvelles /
  déjà importées / retirées, types ignorés, positions obtenues) s'affiche avant l'écriture. Fonctionne
  aussi sur le web (aucun appel réseau). Attention : c'est le relevé du compte **Actions** qu'il
  faut exporter, pas le « relevé consolidé » de tous les comptes (qui ne contient pas les
  opérations sur actions).
- **Revolut — relevé consolidé (import CSV)** : le même écran accepte le relevé consolidé exporté en
  français (tous comptes). Chaque compte trouvé (comptes courants, y compris en CHF ou joints avec
  leur quote-part, et fonds monétaire flexible) est proposé à cocher ; l'import écrit son solde, son
  historique de soldes de fin de journée (courbes) et les intérêts nets du fonds. Ré-importer met à
  jour sans doublon, et un relevé plus ancien complète l'historique sans écraser le solde actuel.
  Les comptes courants déjà suivis par Enable Banking sont décochés par défaut.
- **Snapshots quotidiens** : chaque mise à jour (cours, synchro ou saisie) enregistre au plus un
  point par jour et par compte ; les courbes se construisent à partir de ces points (report de la
  dernière valeur connue pour les comptes non mis à jour). Le snapshot du jour porte aussi la
  +/- value latente et le prix de revient des lignes avec PRU (`gain` / `cost`), base de la vue
  Performance (%).

**Confidentialité & personnalisation**
- **Thèmes** : choix entre le thème **Or** (sombre et or clair, par défaut) et le thème
  **Classique** (bleu-ardoise historique) dans **Paramètres → Affichage**.
- **Journal de debug partageable** : le journal des requêtes réseau (**Paramètres → Outils
  développeur**) est semi-anonymisé à l'enregistrement comme à l'export — noms, numéros de
  compte, identifiants, adresse et commune ne gardent que leurs extrémités ; montants, dates et
  titres restent lisibles pour le diagnostic.
- **Mode confidentialité** : icône œil dans l'en-tête de chaque onglet pour masquer
  instantanément tous les montants (les pourcentages de répartition et de performance restent
  visibles).
- **Verrouillage de l'app** (Android / iOS) : **Paramètres → Sécurité** protège l'ouverture de
  l'app par l'empreinte, le visage ou le code de l'appareil (`expo-local-authentication`), y
  compris au retour après plus d'une minute en arrière-plan. Réglage propre à l'appareil, absent
  des sauvegardes ; indisponible sur le web / Electron.
- **Personnalisation de l'affichage** : choix de la période par défaut des graphiques et de
  la variation, visibilité configurable des rubriques (Immobilier, Emprunts, Diversification, IA).
- **Accessibilité & confort** : boutons, puces, lignes et cases exposent leur rôle et leur état
  aux lecteurs d'écran ; zones tactiles d'au moins 44 px ; transitions discrètes (barres de
  progression, changement de rubrique, détail des conseils) ; sur grand écran (web, Electron,
  tablette) le contenu est centré sur 720 px de large.
- **Design system** : tailles de police, rayons et espacements viennent de tokens partagés
  (`FONT`, `RADIUS`, `SPACE` dans `src/constants/theme.ts`) ; les listes (comptes, postes du
  budget, menus) partagent une même ligne (`ListRow`) qui réagit à l'appui ; les montants sont
  en chiffres à chasse fixe et le texte secondaire respecte un contraste ≥ 4,5:1.
- **Versements, dividendes et plafond du PEA** (comptes Trade Republic) : chaque synchronisation
  rapatrie ~13 mois d'opérations du compte espèces de chaque enveloppe. Chaque opération est
  classée d'après son type (virement entrant ou sortant, intérêts, dividende) ; les achats et
  ventes de titres sont ignorés, et un type inconnu est signalé plutôt que deviné.
  - *Versements nets* (dépôts − retraits) : affichés sur la fiche du compte et, dans le Budget,
    à côté de l'épargne constatée — qui, elle, inclut la performance des marchés.
  - *Dividendes et intérêts reçus* : total sur 12 mois, par année, principaux titres payeurs et
    rendement sur prix de revient des lignes détenues.
  - *Plafond de versements du PEA* : cumul versé / 150 000 € avec barre de progression ; pour un
    PEA non synchronisé, le cumul se saisit dans la fiche du compte. Le conseil « plafond du
    PEA » s'appuie sur ce cumul plutôt que sur la valorisation du plan.
- **Multi-devises** : comptes et lignes en EUR (défaut), USD ou CHF — saisie dans la devise
  d'origine, affichage et courbes convertis en € avec les taux BCE
  ([frankfurter.dev](https://frankfurter.dev), rafraîchis à chaque mise à jour, derniers taux
  conservés hors ligne).
- **Export / import** JSON (sans les identifiants) : sauvegarde intégrale incluant comptes,
  lignes (avec ventilations sectorielles, géographiques, top holdings et frais issus de JustETF),
  historique des snapshots, biens immobiliers, crédits, objectifs d'épargne, scénarios de
  projection sauvegardés, flux constatés (versements, dividendes) et profil de référence de la
  Diversification (avec la répartition personnalisée). Presse-papiers partout, et fichier (partage / sélecteur de documents) sur
  Android. Les exports antérieurs restent rétro-compatibles.

## Lancer l'app

```bash
npm install
npm run web        # version web (http://localhost:8081)
npm run android    # sur émulateur/appareil avec Android Studio, ou scannez le QR avec Expo Go
npm run ios        # sur simulateur/appareil iOS (macOS + Xcode requis)
```

Le plus simple sur téléphone : installer **Expo Go** (Play Store / App Store), lancer
`npx expo start`, scanner le QR code. Pour un binaire autonome :

```bash
npm install -g eas-cli                    # ou préfixer les commandes par `npx`
eas build -p android --profile preview    # APK — nécessite un compte Expo (gratuit)
eas build -p ios --profile preview        # .ipa — nécessite un compte Apple Developer (payant)
```

Le build iOS se fait sur le cloud EAS (pas besoin de macOS pour builder) ; EAS gère le
provisioning (certificat + profil) au premier build via votre login Apple. L'app déclare
`ios.bundleIdentifier` et `android.package` = `fr.perso.patrimoine`. Pour un build local,
`npx expo run:android` (Android Studio) ou `npx expo run:ios` (macOS + Xcode).

### Données de démonstration

`demo/demo-data.json` est un jeu de données **entièrement fictif** (un couple à Lyon : deux
salaires, un T3 avec prêt immobilier + PTZ, un crédit auto, PEA, assurance-vie, compte-titres,
crypto, livrets, budget et objectifs, ~3 ans d'historique). Pour l'essayer : **Paramètres →
Sauvegarde → Importer depuis un fichier** (il remplace les données présentes). C'est lui qui sert
aux captures de l'aperçu.

Il est produit par `demo/generate-demo-data.mjs`, qui simule le foyer jour par jour au lieu
d'écrire des chiffres à la main : cours issus d'un modèle à facteurs (marché commun, crypto à
part, correction de marché), achats mensuels au PEA en titres entiers et DCA crypto qui
déterminent quantités et PRU, dividendes calculés sur les titres détenus, intérêts des livrets
et du fonds euros au 1er janvier, compte courant piloté par les lignes du budget (salaires,
mensualités recalculées des prêts, dépenses quotidiennes et saisonnières, excédent placé,
découvert renfloué depuis le LDDS), snapshots irréguliers comme ceux d'une app qu'on n'ouvre pas
tous les jours. Les dates sont relatives au jour de génération, donc à régénérer quand le fichier
vieillit :

```bash
node demo/generate-demo-data.mjs                          # → demo/demo-data.json, daté d'aujourd'hui
node demo/generate-demo-data.mjs out.json --today=2026-11-16 --seed=7
```

Cours et classification (secteurs, pays, principales lignes des ETF) sont inclus : rien n'est
téléchargé à l'import. Un **Rafraîchir** remplace ensuite les cours fictifs par les cours réels.

## Tests

Toute la logique de `src/lib` — calculs financiers (valorisation, séries temporelles,
amortissement des crédits, estimation immobilière, objectifs, projections, diagnostics de
diversification), mais aussi le store persisté, les sources de cours, le scraper JustETF et
les connecteurs bancaires / crypto — est couverte par une suite de tests unitaires
**[Vitest](https://vitest.dev)** (≈ 98 % des instructions, 92 % des branches).

```bash
npm test              # exécute toute la suite une fois
npm run test:watch    # relance à chaque modification
npm run test:coverage # suite + couverture de src/lib (résumé console, détail dans coverage/)
```

La suite tourne aussi en **CI** (`.github/workflows/tests.yml`) : à chaque ouverture ou mise à
jour d'une pull request, et à chaque merge / push sur `main` (Node 22, `npm ci` puis
`npm run test:coverage`).

Les deux badges en tête de ce README (taux de tests réussis, couverture des lignes de
`src/lib`) reflètent le **dernier run sur `main`**, y compris s'il est rouge. Après les tests,
un second job (seul à avoir le droit d'écriture) transforme les rapports Vitest en JSON au
format [endpoint de shields.io](https://shields.io/badges/endpoint-badge)
(`.github/scripts/make-badges.mjs`) et les force-pushe sur la branche orpheline **`badges`**,
qui ne contient que ces deux fichiers. Aucun service tiers ni secret : shields.io lit les JSON
via `raw.githubusercontent.com` (le dépôt doit rester public ; le cache shields/GitHub peut
retarder la mise à jour de quelques minutes). La couverture est mesurée sur `src/lib` seulement,
le périmètre des tests, avec un **plancher de 90 %** (instructions, branches, fonctions, lignes) :
`npm run test:coverage` — donc la CI — échoue en dessous.

Périmètre : **uniquement de la logique pure** — aucun test d'interface. Les fichiers
vivent dans `test/`, un par module de `src/lib` :

| Fichier | Couvre |
| --- | --- |
| `test/format.test.ts` | formatage des montants / % / durées, masquage « confidentialité », arithmétique de dates |
| `test/fx.test.ts` | conversion de devises (`toEur`, `convert`), rafraîchissement des taux BCE |
| `test/portfolio.test.ts` | valorisation des comptes, plus-values, quote-part, `buildSeries`, mode performance (%) : solde et +/- value latente |
| `test/realestate.test.ts` | amortissement (mensualités constantes **et** paliers/différé), valorisation des biens, courbe patrimoniale |
| `test/houseIndex.test.ts` | interpolation de l'indice des prix des logements (indépendante du fuseau horaire / changement d'heure), rafraîchissement FRED |
| `test/objectives.test.ts` | progression des objectifs, épargne de précaution (suggestion, plan de constitution), effort mensuel |
| `test/projection.test.ts` | CAGR historique, capitalisation, frais, inflation, amortissement futur, atteinte des objectifs |
| `test/diversification.test.ts` | répartition cible par profil, agrégations secteur/pays, seuils des conseils |
| `test/classification.test.ts` | pays depuis l'ISIN, cooldown de re-classification, normalisation des secteurs/pays |
| `test/classifyHoldings.test.ts` | cascade de classification CoinGecko → JustETF → Yahoo → table locale → ISIN, cooldown 7 jours (jamais sur une panne réseau) |
| `test/justetf.test.ts` | scraper JustETF (profils ETF et action, repli `/fr/`, proxies CORS web, délai, cache, « injoignable » ≠ « inconnu ») |
| `test/yahoo.test.ts`, `test/coingecko.test.ts` | cours et conversions Yahoo (cache des taux, GBp), recherche ISIN → ticker, cours/catégories CoinGecko |
| `test/refreshPrices.test.ts` | rafraîchissement global des cours et snapshots du jour |
| `test/localValuation.test.ts` | géocodage et prix/m² DVF pondéré (commune, puis département) |
| `test/store.test.ts` | store persisté : CRUD, suppressions en cascade, import/export, réhydratation, synchronisation masquage/langue/thème |
| `test/connectors.test.ts` | orchestrateur de synchro (identifiants, comptes liés, lignes, snapshot) |
| `test/binance.test.ts`, `test/kraken.test.ts`, `test/enablebanking.test.ts` | connecteurs : signatures HMAC / JWT RS256 revérifiées avec `node:crypto`, valorisation EUR, erreurs |
| `test/traderepublic.test.ts` | login v2 à approbation push, protocole WebSocket (faux serveur), enveloppes CTO/PEA/Private Equity, historique des opérations (pagination, catégories), plafond du PEA |
| `test/cashflows.test.ts`, `test/appLock.test.ts` | versements nets, synthèse des dividendes (12 mois, rendement sur prix de revient), plafond du PEA ; règles de verrouillage de l'app |
| `test/aiCounsel.test.ts` | recherche Yahoo & résolution ISIN, indicateurs techniques (SMA/EMA/RSI/MACD/volatilité/pivots/cône 12M), score 7 facteurs et comité d'investissement Gemini (REST + fallback de modèles) |
| `test/debugLog.test.ts`, `test/confirm.test.ts`, `test/secure.test.ts`, `test/i18n.test.ts` | journal de debug (dont `tracedFetch` : traçage et masquage des secrets des requêtes réseau, et `test/logAnonymize.test.ts` : semi-anonymisation des noms, comptes, identifiants, adresse), dialogues thématisés, stockage des secrets (natif / web), détection de langue, parité des clés fr/en/de et messages de `src/lib` traduits |

Les valeurs de référence des crédits sont recalculées dans les tests par la **formule fermée
de l'annuité**, indépendamment de la simulation mois par mois de `realestate.ts` : les deux
doivent tomber d'accord.

Les modules de `src/lib` sont du TypeScript sans JSX, mais leur graphe d'imports touche quatre
modules natifs Expo/React Native inutilisables sous Node (`expo-localization`, `expo-secure-store`,
AsyncStorage, et `react-native` lui-même, écrit en Flow). `vitest.config.mts` les remplace par
des bouchons en mémoire (`test/stubs/`) — le reste du code testé est le code réel de
l'application, sans mock.

Aucun test ne fait de vraie requête réseau : `fetch` est remplacé par un routeur d'URL simulé
(`test/http.ts`), et la WebSocket de Trade Republic par un faux serveur scripté.

## Windows (application de bureau)

La version Windows empaquette l'export web dans une coquille **Electron**. Un petit serveur HTTP
local (port fixe `8099`) sert le build, et `webSecurity` est désactivé pour lever le CORS : les
connecteurs (Binance, Kraken, Enable Banking, Yahoo, Trade Republic) **fonctionnent** sur Windows,
contrairement à la version navigateur.

```bash
npm run windows:dev     # export web + lancement Electron (test rapide)
npm run windows:build   # génère un installeur .exe dans release/
```

`windows:build` produit un installeur NSIS dans `release/`. Notes :

- Les données (comptes, historique) sont dans le `localStorage` de l'origine `localhost:8099` —
  d'où le **port fixe**, pour les conserver d'un lancement à l'autre.
- Les secrets (clés API, identifiants) utilisent le repli `localStorage` d'`expo-secure-store`
  (pas de coffre-fort OS comme l'Android Keystore) : **moins protégés que sur Android**. À garder
  à l'esprit sur un poste partagé.

## Build Android automatisé (GitHub Actions)

Deux workflows produisent un **APK signé** et le publient dans les
[releases](../../releases) du dépôt. Ils font le même travail par deux chemins
différents — gardez celui qui vous arrange, ou les deux.

| | `APK Android (runner GitHub)` | `APK Android (EAS Build)` |
|---|---|---|
| Où ça compile | Runner Ubuntu GitHub | Serveurs Expo (EAS) |
| Compte Expo | non | oui (`EXPO_TOKEN`) |
| Quota / file d'attente | aucun | quota EAS, file d'attente sur le plan gratuit |
| Signature | votre keystore, via les secrets du dépôt | gérée par EAS |
| Déclenchement | tag `v*` **et** manuel | manuel uniquement |
| Durée typique | ~15 min | build + attente en file |

Les tags `v*` ne déclenchent que le workflow *runner* : si les deux se lançaient,
ils publieraient deux APK sur la même release.

### Lancer un build

- **Par un tag** : `git tag v1.1.0 && git push origin v1.1.0` → release `v1.1.0`
  (release normale, pas pre-release).
- **À la main** : onglet *Actions* → le workflow voulu → *Run workflow*. Sans tag
  fourni, la release s'appelle `v<version de app.json>-<n° de run>` et est marquée
  **pre-release**.

Dans les deux cas l'APK est aussi joint au run lui-même (*artifact*), récupérable
même si la publication de la release échoue.

### Secrets à configurer

*Settings → Secrets and variables → Actions.*

Pour le workflow **runner GitHub** (signature) :

| Secret | Obligatoire | Contenu |
|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | oui | le keystore, encodé en base64 |
| `ANDROID_KEYSTORE_PASSWORD` | oui | mot de passe du **keystore** (le `-storepass`) |
| `ANDROID_KEY_ALIAS` | oui | nom de l'entrée à utiliser dans le keystore (le `-alias`) |
| `ANDROID_KEY_PASSWORD` | non | mot de passe de la **clé** ; à défaut, celui du keystore est réutilisé |

Un keystore est un conteneur pouvant abriter plusieurs clés, chacune repérée par
son **alias** — d'où `ANDROID_KEY_ALIAS`, obligatoire : Gradle doit savoir laquelle
signer. Chaque clé peut en théorie avoir son propre mot de passe, mais le format
**PKCS12** (celui de `keytool` par défaut depuis le JDK 9, donc celui de la commande
ci-dessous) ne le permet pas : `keytool` répond
*« Different store and key passwords not supported for PKCS12 KeyStores »* et ignore
la valeur. `ANDROID_KEY_PASSWORD` n'est donc utile que pour un ancien keystore **JKS**
dont la clé a un mot de passe distinct ; sinon, ne le déclarez pas.

Générez le keystore **une fois** et conservez-le précieusement : Android refuse
d'installer une mise à jour signée par une autre clé, donc le perdre signifie
désinstaller/réinstaller l'app (et perdre ses données) à la prochaine version.

```bash
keytool -genkeypair -v -keystore release.keystore \
  -alias finances -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.keystore    # macOS : base64 -i release.keystore
```

**Le secret doit contenir un keystore Java (PKCS12 ou JKS) encodé en base64, pas
un `.pem`.** Gradle ne sait pas signer depuis une clé/certificat PEM : il attend un
conteneur de clés. Si vous partez d'un PEM, convertissez-le d'abord — c'est aussi
là que se fixe l'alias :

```bash
openssl pkcs12 -export -inkey cle.pem -in certificat.pem \
  -name finances -out release.keystore     # -name = ANDROID_KEY_ALIAS
base64 -w0 release.keystore
```

Le workflow décode le secret puis contrôle le keystore avant de compiler, et
distingue dans son message d'erreur les quatre cas : base64 invalide, fichier qui
n'est pas un keystore (le cas du PEM), mot de passe erroné, alias introuvable — ce
dernier listant les alias réellement présents.

Pour le workflow **EAS** : un seul secret `EXPO_TOKEN`
([expo.dev](https://expo.dev) → *Account settings* → *Access tokens*). Le profil
utilisé par défaut est `preview`, déclaré en `buildType: apk` dans `eas.json` —
`production` produit un **AAB** (dépôt Play Store), non installable directement,
et le workflow s'arrête avec un message explicite si on le lui demande.

### Signature : pourquoi un script de patch

Les dossiers natifs ne sont pas versionnés (CNG) : le workflow runner les régénère
avec `expo prebuild`, et le template Expo signe le buildType `release` avec la
**clé de debug**. `.github/scripts/apply-release-signing.mjs` injecte la vraie
signingConfig dans le Gradle généré, et le workflow vérifie ensuite avec
`apksigner` que l'APK publié n'est pas signé en debug — au moindre doute, le job
échoue plutôt que de publier.

## Configurer les synchronisations

### Binance / Kraken

1. Créez une clé API **lecture seule** (Binance : Gestion API, décochez trading/retraits ;
   Kraken : Settings → API, permission « Query Funds » uniquement).
2. Onglet **Connexions** → Binance ou Kraken → collez clé + secret.
3. Les clés sont stockées chiffrées dans l'Android Keystore (via `expo-secure-store`).

### Banques françaises (Enable Banking)

1. Créez un compte sur [enablebanking.com](https://enablebanking.com) et une **application**
   (environnement Production). En mode « restricted production » (gratuit, sans contrat),
   seuls les comptes que **vous** liez sont accessibles.
2. Enable Banking **n'accepte que des URL de redirection https** (pas de schéma
   `patrimoine://`). Deux options :
   - **Recommandé (GitHub Pages)** : la page [`docs/eb-callback.html`](docs/eb-callback.html)
     est prête à être déployée. Sur GitHub : *Settings → Pages → Deploy from a branch →*
     votre branche *→ dossier `/docs`*. L'URL à enregistrer chez Enable Banking sera
     `https://<votre-pseudo>.github.io/<nom-du-repo>/eb-callback.html`. Après validation chez
     la banque, cette page renvoie automatiquement vers l'app (`patrimoine://eb-callback`).
   - Tout autre hébergement statique (Cloudflare Pages, Netlify…) fonctionne aussi : servez le
     même fichier et enregistrez son URL https.
   - À défaut : enregistrez n'importe quelle URL https que vous contrôlez ; après validation,
     copiez l'URL complète de la page atteinte (elle contient `?code=…`) et collez-la dans
     l'app (champ « URL de redirection reçue »).
3. Onglet **Connexions** → « Banques françaises via Enable Banking » → collez l'Application ID,
   la clé privée PEM et la même URL https.
4. Choisissez votre banque, validez le consentement DSP2 chez elle (valable ~90 jours),
   les soldes sont importés.

### Google Gemini (InvestCounsel IA)

1. Créez une clé API Google Gemini personnelle (par exemple sur [Google AI Studio](https://aistudio.google.com/apikey)).
2. Ouvrez **Paramètres → Intelligence Artificielle (Gemini)** (ou **Paramètres → Connexions → Google Gemini**) et enregistrez votre clé API.
3. Comme pour Binance, Kraken et Trade Republic, la clé est chiffrée dans le stockage sécurisé de l'appareil (`expo-secure-store`, Keychain iOS / Keystore Android) sous la clé `patrimoine.secret.gemini.apiKey` et n'est **jamais** incluse dans les exports ou sauvegardes JSON.

## Confidentialité & Données transmises à l'IA (Google Gemini)

- **Aucune donnée personnelle ni patrimoniale n'est envoyée à l'IA** :
  - Ni vos comptes (`Account`), ni vos établissements bancaires, ni vos soldes, ni votre patrimoine total ;
  - Ni les quantités détenues, ni les montants investis, ni votre prix de revient unitaire (PRU) ou vos plus/moins-values latentes (le bandeau *« Position en portefeuille »* est calculé **100 % localement** sur l'appareil et n'est jamais injecté dans le prompt) ;
  - Ni vos biens immobiliers, ni vos crédits, ni vos objectifs d'épargne, ni vos revenus ou dépenses.
- **Ce qui est envoyé à l'API Google Gemini** (uniquement lorsque vous cliquez manuellement sur *« Lancer l'analyse Gemini »*, en appel direct depuis votre appareil vers `generativelanguage.googleapis.com` avec votre clé API) :
  1. **Les données publiques de marché du seul titre analysé** issues de Yahoo Finance : symbole ticker, nom de l'instrument, type (`EQUITY` / `ETF`), code ISIN, place de cotation, devise, secteur/industrie, cours spot, plages 1J et 52 semaines, performances publiques (`1J`, `1S`, `1M`, `3M`, `6M`, `1A`, `5A`), dividende sur 12 mois glissants, indicateurs techniques calculés sur l'historique public des cours (`SMA 20/50/200`, `EMA 20`, `RSI 14`, `MACD`, volatilité annualisée, *max drawdown*, `ATR 14`, ratio de Sharpe estimé, pivots `S1/S2/R1/R2`, score algorithmique 7 facteurs, cône statistique 3M/12M) et jusqu'à 8 titres publics d'actualités de marché (`titre`, `éditeur`, `date`).
  2. **Les paramètres génériques d'analyse** choisis sur l'écran : horizon cible (`SHORT_TERM` / `MEDIUM_TERM` / `LONG_TERM`), profil de risque générique (`CONSERVATIVE` / `BALANCED` / `AGGRESSIVE`), langue d'affichage (`fr` / `en` / `de`), le pré-prompt système et, uniquement si vous en saisissez une, votre **question ou note libre** (champ optionnel — veillez à n'y saisir aucune information personnelle si vous ne souhaitez pas la transmettre à Google).

## Architecture

```
src/
  app/                 écrans (expo-router) : 5 onglets — Synthèse / Patrimoine (Comptes,
                       Immobilier, Emprunts) / Budget / Analyse (Diversification, IA) /
                       Paramètres (connexions, sauvegarde, affichage, entretien de l'historique,
                       reclassification globale des lignes) —, détail de compte et de bien,
                       formulaires (compte, ligne, bien, prêt, flux de budget), flux Enable Banking.
                       `holding-detail` : écran de détail d'une ligne détenue — données de marché,
                       analyse complète InvestCounsel AI intégrée (`StockCounselView`), répartition
                       sectorielle, géographique, top positions cliquables, TER, source de
                       classification (JustETF / Yahoo / CoinGecko / référence locale).
  components/          sections/ (rubriques des onglets Patrimoine et Analyse), LineChart (SVG), StockCounselView, AllocationBar, PieChart, ProgressBar, ThemedDialog, primitives UI
  lib/
    types.ts           modèle : Account, Holding, Snapshot, Connection, Property, Loan, BudgetItem,
                       InvestmentOp (journal des relevés importés)
    store.ts           store zustand persisté (AsyncStorage)
    secure.ts          secrets (expo-secure-store, repli localStorage sur web)
    aiCounsel.ts       moteur InvestCounsel AI : données Yahoo multi-échelle, indicateurs techniques, cône de projection et API Gemini
    accountMerge.ts    fusion d'un compte manuel dans un compte synchronisé (plan + application)
    budget.ts          budget récurrent : capacité d'épargne, épargne constatée, repère 50/30/20
    budgetFlow.ts      diagramme de flux du budget (Sankey) : graphe équilibré et mise en page
    portfolio.ts       valorisation comptes + construction des séries temporelles
    realestate.ts      estimation des biens, amortissement des crédits (constant/paliers)
    prices/            Yahoo Finance, CoinGecko, JustETF scraper (ETFs & actions) & indice INSEE
    connectors/        Binance, Kraken, Enable Banking (JWT RS256), Trade Republic, Fortuneo (OAuth PKCE + SMS), BoursoBank
    imports/           relevés CSV Revolut : compte Actions (journal, PRU) et relevé consolidé
    nativeCookies.ts   accès au module natif local modules/native-cookies (cookies posés pour fetch)

modules/native-cookies/ module natif Expo local (Kotlin / Swift) : pose un cookie dans le
                       magasin natif de fetch — requis par le connecteur BoursoBank
test/                  tests unitaires Vitest des calculs (voir « Tests »), + bouchons
                       des modules natifs dans test/stubs/
demo/                  générateur du jeu de données fictif + le fichier importable
tools/                 fortuneo-probe.mjs : sonde à lancer sur son propre compte Fortuneo
docs/screenshots/      captures du README (or/ et classique/)
AGENTS.md              règles transverses pour les agents de code (lu via CLAUDE.md)
.claude/skills/        notes par domaine pour les agents (connecteurs, budget, graphiques,
                       tests, CI…) : un SKILL.md chargé à la demande, indexé dans AGENTS.md
```

Données locales : documents (comptes, lignes, snapshots, connexions, biens et crédits immobiliers)
en JSON dans AsyncStorage ; secrets à part dans le stockage sécurisé. La valeur d'un bien et le
capital restant dû d'un crédit étant calculables analytiquement à toute date, la courbe immobilière
est dérivée sans stocker de snapshots. Aucun serveur tiers autre que les API officielles citées.

## Pourquoi certaines choses sont comme elles sont

<details>
<summary>DSP2, agrégateurs, Trade Republic, CORS — les contraintes qui façonnent l'app</summary>
<br/>

- **DSP2 ne couvre que les comptes de paiement.** Les PEA, CTO, assurances vie et PER ne sont
  accessibles que via les connecteurs propriétaires d'agrégateurs B2B payants (Powens, Linxo…).
  Sans backend ni contrat B2B, la seule voie est la saisie manuelle + valorisation automatique
  par les cours publics. C'est le choix de cette app.
- **Enable Banking** est le seul agrégateur agréé avec un mode gratuit self-service
  (« restricted production ») limité à **vos propres comptes** — exactement le cas d'usage ici.
  Revolut, Fortuneo et BoursoBank n'exposent **pas** d'API directe pour les particuliers (DSP2
  réservé aux prestataires agréés) : on passe donc par Enable Banking (Revolut = entité
  lituanienne, Fortuneo et BoursoBank = France). Pour l'**assurance-vie et le PEA Fortuneo**, hors
  DSP2, le connecteur Fortuneo reprend l'API JSON de l'espace client web (code SMS à chaque
  connexion, Android uniquement, peut casser si Fortuneo la change). Pour les **actions Revolut**, le relevé CSV est
  la seule source exploitable (les clients non officiels de l'app Revolut sont abandonnés et font
  signaler le compte) : d'où l'import de fichier plutôt qu'une synchro.
- **Trade Republic** n'a aucune API officielle : le connecteur reprend le protocole non officiel
  du web-login (téléphone/PIN → code 2FA) et du flux WebSocket. Conséquences : validation 2FA à
  **chaque** synchronisation (pas de synchro silencieuse), fonctionne uniquement en natif Android,
  et **peut casser** si Trade Republic change son protocole ou active son pare-feu applicatif.
- **BoursoBank** n'a pas d'API pour les particuliers non plus : le connecteur rejoue le site
  client, comme le projet libre [bourso-api](https://github.com/azerpas/bourso-api) (MIT), dont
  seul le protocole est repris. Il peut **casser** à chaque changement du site (clavier virtuel,
  pages de connexion) et échoue alors avec un message explicite plutôt que d'importer des
  chiffres faux. Il a besoin d'un petit module natif local (`modules/native-cookies`) : le site
  pose un cookie en JavaScript que le `fetch` de React Native ne sait pas transmettre seul sur
  Android — d'où un APK récent (le module est compilé par `expo prebuild`, comme le reste).
- **Yuh** (néobanque suisse) est hors périmètre DSP2 et n'expose pas d'API personnelle : suivi
  manuel uniquement.
- **CORS** : dans un navigateur, les API Binance, Kraken, Yahoo, Enable Banking, Trade Republic,
  Fortuneo et BoursoBank refusent les appels cross-origin. Ces fonctions marchent dans les apps natives (**Android**,
  **iOS** — pas de CORS en natif ; Trade Republic reste toutefois Android uniquement). Sur le web,
  le suivi manuel et CoinGecko fonctionnent.

</details>

## Avertissement légal & réglementaire (Non-CIF)

Outil de suivi personnel et d'information à vocation strictement pédagogique :
- **Absence de conseil en investissement (Non-CIF)** : ni cette application, ni ses diagnostics de diversification ou de fiscalité, ni ses simulations de projection, ni le module d'analyse technique et d'intelligence artificielle **InvestCounsel IA (Google Gemini)** ne constituent un conseil en investissement financier (CIF), une recommandation personnalisée d'achat ou de vente, ou une sollicitation au sens de la réglementation financière (AMF / MiFID II).
- **Limites des données et de l'IA générative** : les valorisations et cours proviennent d'API publiques non garanties et peuvent être approximatifs ou différés. Les analyses et cibles de cours produites par des modèles statistiques ou par l'intelligence artificielle générative (Google Gemini) sont expérimentales et peuvent comporter des erreurs, approximations, biais ou hallucinations.
- **Risque de perte en capital** : les performances passées et les simulations ne préjugent pas des performances futures. Tout investissement sur les marchés financiers ou immobiliers comporte un risque de perte en capital — rapprochez-vous d'un conseiller financier agréé avant toute décision d'investissement.
