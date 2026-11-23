# World Atlas

[Русский](README.md) · [English](README.en.md) · **Français** · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

**Un atlas personnel pour explorer les pays, comparer les conditions de vie et prendre des notes.** L’application fonctionne dans un navigateur sur ordinateur. Son interface est disponible en russe et en anglais.

[Captures](#captures-décran) · [Développement](#développement) · [Démarrage](#démarrage)

[![Carte du monde et fiche des États-Unis](docs/screenshots/map.png)](docs/screenshots/map.png)

## Fonctionnalités

| Vue | Utilisation |
| --- | --- |
| **Carte et globe** | Rechercher un lieu, l’enregistrer dans une catégorie, consulter sa fiche, mesurer une distance, dessiner sur la carte ou superposer des contours de pays. |
| **Overview** | Explorer le graphe des pays et territoires enregistrés, déplacer ses nœuds et ouvrir les notes associées. |
| **Charts** | Trier et filtrer les évaluations, consulter le graphique en anneau et filtrer la chronologie des ajouts par période. |
| **Compare** | Comparer jusqu’à six pays. Consulter les valeurs, les sources et la couverture des données. Choisir un classement selon les données, les notes personnelles ou une moyenne à parts égales. |
| **Notes** | Rédiger des notes avec images, tableaux, dessins et pièces jointes audio. La barre latérale peut se réduire à une colonne de drapeaux. La dictée est disponible après installation du modèle local. |
| **Tags, Table et Favorites** | Classer les lieux par couleur, les consulter en tableau et retrouver ses favoris. |
| **Workspaces** | Séparer les ensembles de lieux, de notes et de comparaisons selon le projet de recherche. |

La sauvegarde JSON des données des pays contient les lieux, les favoris, les notes, les enregistrements et toutes les catégories avec leurs couleurs et leur ordre. La sauvegarde des réglages transfère les préférences et les catégories tout en conservant les pays enregistrés. Chaque import s’applique à l’espace de travail choisi.

## Captures d’écran

Sélectionnez une image pour l’ouvrir en taille réelle.

| Comparaison de pays | Graphique en anneau |
| --- | --- |
| [![Comparaison de pays](docs/screenshots/comparison-current.png)](docs/screenshots/comparison-current.png) | [![Graphique en anneau](docs/screenshots/charts-ring.png)](docs/screenshots/charts-ring.png) |

| Éditeur de notes | Chronologie des ajouts |
| --- | --- |
| [![Éditeur de notes](docs/screenshots/notes-current.png)](docs/screenshots/notes-current.png) | [![Chronologie des ajouts](docs/screenshots/charts-addition-timeline.png)](docs/screenshots/charts-addition-timeline.png) |

| Graphe des lieux | Notes par pays |
| --- | --- |
| [![Graphe des lieux](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Notes par pays](docs/screenshots/charts.png)](docs/screenshots/charts.png) |


## Architecture

L’interface utilise React, TypeScript et Vite. La carte et les graphiques reposent sur MapLibre GL JS, OpenFreeMap, D3, Recharts et Canvas. Une source de secours puis des contours intégrés prennent le relais si le fond principal échoue. Le redimensionnement du panneau inférieur ajuste la zone visible de la carte. Le graphe utilise une grille spatiale et un cache pour ses libellés. [Mesures de performance](docs/performance-2026-11-14.md) · [Interactions avec la carte](docs/map-interaction-review.md)

L’indice Atlos repose sur les indicateurs communs aux pays comparés et donne le même poids à chaque rubrique. Les indicateurs présentés à titre informatif restent visibles. Les principales sources sont les bases WDI et WGI de la Banque mondiale et les données HDR du PNUD. [Méthode et API](docs/comparison-api.md) · [Sources](docs/comparison-source-review-2026-11-05.md)

L’éditeur repose sur Tiptap et ProseMirror. Le serveur utilise Node.js et Express, avec PostgreSQL facultatif et un stockage dans le navigateur. Chaque espace dispose de ses propres clés de stockage. La dictée locale utilise whisper.cpp et Whisper Small.

## Développement

Le premier commit conservé date du **21 octobre 2026**. Au **22 novembre 2026**, la branche `main` comptait **73 commits** avant cette mise à jour.

Du **4 au 21 novembre**, les journaux indiquent environ **19 h 48 d’activité Codex**. Cela comprend 14 h 35 du relevé précédent et environ 5 h 13 supplémentaires. Les intervalles qui se chevauchent sont comptés une seule fois et les pauses de plus de 15 minutes sont exclues. Le travail manuel et les conversations indisponibles restent hors relevé.

## Modèles et jetons

Les journaux conservés confirment **au moins 924 771 545 jetons** sur sept modèles, dont **321 460 031** du 18 au 21 novembre. Les jetons en cache sont inclus dans les entrées, et ceux de raisonnement dans les sorties. Le nouveau relevé utilise les variations des compteurs cumulés et écarte les relevés répétés.

| Modèle | Entrée | En cache | Sortie | Raisonnement | Total | Estimation API, USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 381 986 992 | 376 881 792 | 685 976 | 169 821 | 382 672 968 | 88,64 |
| `gpt-6.1-sol` | 345 613 374 | 338 555 008 | 1 286 244 | 571 626 | 346 899 618 | 89,93 |
| `gpt-6.1-terra` | 154 409 180 | 151 439 232 | 140 612 | 22 127 | 154 549 792 | 17,84 |
| `gpt-6-astra` | 25 560 153 | 23 577 344 | 40 538 | 5 183 | 25 600 691 | 45,43 |
| `gpt-6-sol` | 7 578 422 | 7 296 768 | 19 886 | 7 881 | 7 598 308 | 2,22 |
| `gpt-6-luna` | 7 028 788 | 6 619 648 | 10 173 | 3 504 | 7 038 961 | 0,07 |
| `gpt-6.2-astra` | 410 246 | 320 384 | 961 | 94 | 411 207 | 0,89 |
| **Total relevé** | **922 587 155** | **904 690 176** | **2 184 390** | **780 236** | **924 771 545** | **245,01** |

L’équivalent estimé aux tarifs API Standard est de **245,01 USD**, dont 163,44 USD issus du relevé précédent et 81,57 USD pour le 18–21 novembre. L’estimation tient compte des entrées, du cache, des sorties et du contexte long. Les frais réels de Codex et de l’abonnement restent inconnus. [Tarifs OpenAI API](https://developers.openai.com/api/docs/pricing)

## Coût de développement

La réalisation d’une application comparable représente **500 à 900 heures**, pour une estimation de **12 500 à 44 100 USD** à un tarif de 25 à 49 USD par heure. Le périmètre comprend la carte, les comparaisons statistiques, les visualisations, les notes et la dictée, les espaces de travail, la conception et les vérifications. En ajoutant l’équivalent API, l’ordre de grandeur est de **12 750 à 44 350 USD**. L’hébergement et la maintenance sont à prévoir séparément. [Tarifs indicatifs Clutch](https://clutch.co/developers/pricing)

## Démarrage

Si Windows autorise l’exécution de `Start World Atlas.bat`, ouvrez-le après avoir installé Node.js. Il installe les dépendances au premier démarrage et ouvre l’atlas dans votre navigateur. Si Smart App Control bloque le fichier téléchargé, utilisez les commandes ci-dessous.

1. Téléchargez et extrayez entièrement le [ZIP GitHub](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/main.zip), ou clonez le dépôt.
2. Installez [Node.js 24 LTS](https://nodejs.org/en/download/) et npm avec l’installateur officiel Windows (.msi).
3. Dans l’Explorateur, ouvrez le dossier contenant `package.json`, saisissez `cmd` dans la barre d’adresse et appuyez sur Entrée.

```bat
npm.cmd ci
npm.cmd start
```

Ouvrez [l’atlas dans le navigateur](http://127.0.0.1:39173/) et laissez le terminal ouvert. Aux prochains démarrages, `npm.cmd start` suffit. Le dossier extrait contient aussi [Start Here.html](Start%20Here.html).

La version téléchargée utilise une adresse distincte du serveur de développement sur le port 5173. Son API utilise le port 39174. Les lieux, les notes et les réglages restent dans le profil du navigateur. Un nouveau profil démarre avec un atlas vide. Pour déplacer les données, exportez puis importez une sauvegarde. La synchronisation PostgreSQL réservée à un seul utilisateur nécessite `ATLAS_SINGLE_USER_SYNC=1` et `DATABASE_URL`. Utilisez `npm.cmd run dev` pour ce mode. La carte détaillée et l’actualisation des sources nécessitent Internet. Sous Windows x64, `npm.cmd run setup:speech` installe la dictée locale. Pour compiler le projet, utilisez `npm.cmd run build`.
