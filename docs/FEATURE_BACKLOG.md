# Backlog fonctionnalités SkyTrace

Rédigé le 2026-12-11 à partir de `main` (commit `31d8cd5`), du README, de `PRODUCT.md`, de l'audit comparatif du 2026-10-14 et des issues ouvertes. Ce fichier ne remplace pas les [issues GitHub](https://github.com/amassias/OpenSky-Flight-Tracking/issues), qui restent le suivi officiel : chaque item retenu doit y devenir une issue.

**Lecture des colonnes.** Valeur : intérêt pour un passionné ou un voyageur curieux. Effort : S (≤ 1 jour), M (2 à 4 jours), L (> 1 semaine). Données : « à valider » veut dire que la source gratuite, sa licence et ses limites n'ont pas encore été vérifiées. Le principe produit reste : chaque donnée doit dire si elle est live, enregistrée, estimée ou absente.

## Déjà ouvert (dette et fiabilité)

À traiter avant d'empiler des fonctionnalités, car ils touchent la fiabilité de la carte.

| Issue | Sujet |
| --- | --- |
| #27 | Superviser la publication de l'instantané mondial |
| #30 | Récupérer la carte après une perte du contexte WebGL |
| #31 | Stabiliser la sélection dans la liste pendant le suivi d'un vol |
| #3 (B29) | Compléter le catalogue des compagnies (Volotea, City Airlines, non-IATA) |
| #4 (B41) | Captures de régression visuelle avec vraies tuiles |
| #5 (B51) | Rafraîchir `aircraft-history` et `faa-registry` automatiquement |
| #6 (B65) | LCP de la carte (choix de la source de tuiles) |
| #7 à #9 (B66 à B68) | Refonte de `server.py`, `api_client.py`, `App.tsx` |
| #10 (B69) | Content-Security-Policy en mode bloquant |

## P1 : prochaine vague

| ID | Fonctionnalité | Valeur | Effort | Données | Critère d'acceptation |
| --- | --- | --- | --- | --- | --- |
| F01 | **Interface en français** (i18n FR/EN, choix mémorisé, langue du navigateur par défaut) | Haute | M | aucune | Tous les textes passent par un dictionnaire. Aucun texte en dur ne reste dans les composants. Les tests e2e tournent dans les deux langues. |
| F02 | **Superposition météo sur la carte** (radar de précipitations, nuages) avec bouton et légende | Haute | M | à valider (tuiles radar gratuites) | Calque activable depuis Display, horodatage visible, désactivé par défaut, sans effet sur le LCP. |
| F03 | **Replay d'un vol terminé** : relire la trace d'un vol récent avec curseur de temps et vitesse x1/x10/x60 | Haute | L | traces déjà utilisées (TheAirTraffic, ADSB.lol) | Lecture, pause, saut au point. La source et l'heure UTC du dernier point restent affichées. |
| F04 | **Alertes sur la watchlist** : atterrissage, décollage, changement de squawk, vol qui entre dans la vue (notifications navigateur, sans compte) | Haute | M | live existant | L'utilisateur choisit les événements par avion. Aucune donnée n'est envoyée au serveur au-delà des requêtes live. |
| F05 | **Mode « au-dessus de moi »** : liste triée par distance et direction, cap relatif (« au nord-est, 8 km, 3 200 m »), rafraîchie avec la position | Haute | S | géolocalisation déjà en place | Fonctionne hors permission en retombant sur le centre de la carte, avec libellé explicite. |
| F06 | **Export de trace** (GPX, KML, CSV) d'un vol sélectionné | Moyenne | S | traces existantes | Le fichier contient la source, l'heure du dernier point et la mention des points estimés exclus. |
| F07 | **Filtres enregistrables et par flotte** : préréglages nommés (« A380 », « hélicoptères », « sous 3 000 m »), filtre par compagnie depuis la fiche | Haute | S | catalogues existants | Un préréglage se partage par URL et se restaure au rechargement. |
| F08 | **PWA installable** : manifeste, icônes, dernier instantané disponible hors ligne avec bandeau « données du <heure> » | Moyenne | M | aucune | Lighthouse PWA vert. Le mode hors ligne n'affiche jamais un avion comme live. |

## P2 : ensuite

| ID | Fonctionnalité | Valeur | Effort | Données |
| --- | --- | --- | --- | --- |
| F09 | **Espaces aériens et zones** (FIR, TMA, zones réglementées) en calque | Moyenne | L | à valider |
| F10 | **Fonds de carte alternatifs** : satellite, relief, carte aéronautique | Moyenne | M | à valider (licences) |
| F11 | **Carte de densité du trafic** (heatmap sur les dernières 24 h, par zone) | Moyenne | L | historique à construire |
| F12 | **Statistiques de la vue** : compagnies et types dominants, altitude moyenne, nombre d'avions par catégorie | Moyenne | S | live existant |
| F13 | **Fiche compagnie et fiche type** : flotte observée en ce moment, logo, lien vers les avions visibles | Moyenne | M | catalogues existants |
| F14 | **Fiche aéroport enrichie** : retards historiques, piste en service observée, trafic par heure sur 24 h | Moyenne | M | OpenSky, METAR |
| F15 | **Suivi de plusieurs avions à la fois** (cadrage automatique sur le groupe) | Moyenne | M | live existant |
| F16 | **Image de partage** (carte OpenGraph d'un vol : route, altitude, photo avec crédit) | Moyenne | M | photos existantes |
| F17 | **Repères de rareté** : avions militaires, gouvernementaux, cargos spéciaux, appareils peu fréquents, avec badge et filtre | Moyenne | M | à valider (listes publiques) |
| F18 | **Historique des urgences** (7500, 7600, 7700) des dernières 24 h avec position et issue | Basse | M | à construire |

## P3 : idées à instruire

| ID | Idée | Frein principal |
| --- | --- | --- |
| F19 | Vue 3D inclinée avec relief et altitude réelle | Coût GPU sur mobile |
| F20 | Widget intégrable (iframe ou composant) pour un aéroport ou une zone | Quotas des fournisseurs |
| F21 | API publique documentée en lecture seule | Licences des sources, coût serveur |
| F22 | Mode « sortie aéroport » : balisage de pistes et de taxiways pour le suivi au sol | Source de données de surface |
| F23 | Comparaison de deux vols (profils d'altitude superposés) | Intérêt réel à confirmer |

## Avancement (2026-12-11)

| ID | Statut |
| --- | --- |
| F01 | Partiel : coque, recherche, filtres, liste, titres du détail, alertes, suivis, raccourcis et messages de carte traduits. Tableaux d'aéroport, visite guidée et le contenu du détail du vol restent en anglais. |
| F02 | Fait : radar RainViewer optionnel, jusqu'au zoom 7 réel. |
| F04 | Fait, limité aux avions de la vue actuelle et à la page ouverte. |
| F05 | Livré : « Au-dessus de moi » trie les avions de la vue depuis la position du visiteur, avec distance et direction. |
| F06 | Fait : GPX et CSV. |
| F07 | Partiel : préréglages intégrés et personnels, sans partage par URL. |
| F08 | Fait : coque hors ligne, aucune donnée live en cache. |
| F12 | Fait. |
| F13 | Partiel : filtre par opérateur depuis la fiche, pas de page compagnie ni type. |
| F03 | Fait : lecture de la trace enregistrée (×1 à ×300), trous de plus de 5 minutes signalés. |
| F15 | Partiel : un bouton cadre d'un coup tous les avions suivis visibles dans la vue. Pas de suivi caméra continu de plusieurs avions. |
| F17 | Livré : le backend lit le bit militaire de `dbFlags` (adsb.lol/adsb.fi), filtre « Military aircraft only » et préréglage Military dans la carte, mention dans le détail du vol. Couvre le flux de la vue, pas le snapshot mondial. Les autres bits (LADD, PIA) sont ignorés volontairement. |
| F10 | Livré : fond satellite quotidien NASA GIBS (VIIRS NOAA-20, date affichée, jamais présenté comme direct), ombrage du relief (tuiles AWS) et couche nuages infrarouges (Meteosat toutes les 15 min sur l'Europe et l'Afrique, composite mondial DWD jusqu'à 3 h ailleurs), tous désactivés par défaut. Manque : étiquettes de lieux sur le fond satellite. |
| F09 | Livré pour les États-Unis : espaces aériens FAA (classes B, C, D, E, Mode C) avec limites au clic. Aucune source gratuite à licence claire pour le reste du monde : OpenAIP est écarté (licence non confirmée, probablement non commerciale), et la couche le dit hors des États-Unis. |
| F11 | Partiel : calque « Traffic density » (carte de chaleur des avions en vue à l'instant, activable dans Display). Pas d'historique 24 h : il demande un stockage côté serveur qui n'existe pas. |
| F14 | Partiel : histogramme des mouvements enregistrés par heure locale (historique) et piste observée d'après les avions en vue alignés. Pas de retards historiques (pas de stockage). La piste en service par le vent existait déjà. |
| F18 | Partiel : journal des urgences vues par ce navigateur sur 24 h (dernière position, plage horaire), dans l'onglet Alerts. Ce n'est pas un historique mondial ni l'issue des incidents : cela demande un stockage serveur. |
| F23 | Livré : « Compare altitude with another flight » épingle un vol puis superpose son profil à celui d'un autre vol, alignés sur le temps écoulé depuis le premier relevé. |
| F16 | Livré sans serveur : bouton « Save a share image » qui dessine une image 1200×630 dans le navigateur (partage natif sinon téléchargement). Pas de photo (crédit par image). Pas d'aperçu OpenGraph par lien : il demanderait une fonction serveur. |
| F19 | Livré : « 3D terrain view » incline la carte sur le relief réel (AWS), désactivé par défaut, avec avertissement batterie. L'altitude des avions n'est pas dessinée à l'échelle. |
| F20 | Livré : `/embed?at=lat,lon,zoom` (carte seule, `panel=1` pour garder le panneau), cadrable dans une iframe. Mêmes quotas que l'application. |
| F21 | Livré en documentation : `docs/API.md` décrit les points d'accès en lecture seule, les conditions d'usage et les sources à citer. Pas de clé ni d'offre supérieure : les licences des sources l'interdisent. |
| F22 | Livré : « Airport layout » (pistes, taxiways, aires) depuis OpenStreetMap via Overpass avec plusieurs serveurs de secours. Vérifié le 2026-12-12 sur Genève avec de vraies données OSM (2 pistes, 155 taxiways, 8 aires) servies par un miroir suisse ; l'instance principale bannit l'adresse de ma machine de test, donc la chaîne complète via les serveurs mondiaux n'a pas pu être exercée d'ici. |

## Ordre proposé

1. Fiabilité : #30, #31, #27.
2. Gains rapides : F05, F06, F07, F12.
3. Visibilité du produit : F01, F02, F04.
4. Chantiers lourds : F03, puis F08.

## Pour chaque item retenu

- Vérifier la source de données, sa licence et ses limites avant d'écrire du code, comme dans les audits `docs/audits/`.
- Écrire l'issue avec le critère d'acceptation ci-dessus et le plan de test (Vitest, pytest, Playwright).
- Garder l'état de fraîcheur visible dans l'interface : live, enregistré, estimé ou indisponible.
