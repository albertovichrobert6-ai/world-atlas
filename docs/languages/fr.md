# World Atlas

[![Carte de World Atlas avec la fiche des États-Unis, les étoiles de notation et les pays étiquetés](../screenshots/map.png)](../screenshots/map.png)

**Un atlas personnel pour explorer les pays, comparer les statistiques publiées et prendre des notes de recherche.** Utilisez-le comme application Windows ou lancez-le depuis le code source dans un navigateur sur ordinateur.

[English](../../README.md) · [Русский](ru.md) · **Français** · [Español](es.md) · [Português](pt.md) · [Deutsch](de.md)

[Premiers pas](#premiers-pas) · [Fonctionnalités](#fonctionnalités) · [Captures d’écran](#captures-décran) · [Données et stockage](#données-et-stockage) · [Historique du développement](#historique-du-développement)

## Premiers pas

### Lancement depuis le code source dans un navigateur sur ordinateur

1. Téléchargez [l’archive ZIP du code source de desktop/electron](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/desktop/electron.zip) et sélectionnez **Extraire tout**. L’archive pèse environ **73 Mio** et le code extrait occupe environ **92 Mio**.
2. Installez [Node.js 24 LTS](https://nodejs.org/en/download/) avec npm.
3. Si Windows a bloqué le fichier téléchargé **Start World Atlas.bat**, cliquez dessus avec le bouton droit et ouvrez **Propriétés**. Dans l’onglet **Général**, sélectionnez **Débloquer** si l’option apparaît, puis cliquez sur **Appliquer** et **OK**.
4. Double-cliquez sur **Start World Atlas.bat**. Laissez la fenêtre du lanceur ouverte pendant que vous utilisez l’atlas.

Si votre stratégie Windows interdit l’exécution des fichiers batch, ouvrez un terminal dans le dossier contenant `package.json`, puis exécutez `npm.cmd ci` suivi de `npm.cmd start`. Le lanceur standard rend [l’atlas accessible dans votre navigateur](http://127.0.0.1:39173/). Le lanceur fourni avec Node utilise le port 5173 pour son profil de navigateur existant.

### Application Windows

Téléchargez la dernière version pour Windows x64 sur [GitHub Releases](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest). Choisissez **WorldAtlas-Setup.exe** pour installer World Atlas ou **WorldAtlas.exe** pour la version portable.

## Fonctionnalités

| Vue | Possibilités |
| --- | --- |
| **Carte et globe** | Recherchez des pays, des villes et des lieux, retrouvez les pays sélectionnés récemment et étiquetez des pays et territoires. Ouvrez des fiches avec des informations sourcées, des notes, une note personnelle et une commande de comparaison indépendante. Mesurez les distances, dessinez sur la carte ou superposez les contours des pays pour comparer leurs tailles. |
| **Vue d’ensemble** | Explorez les liens entre les pays et les territoires étiquetés. Déplacez les nœuds et ouvrez les notes sur les pays. Deux réglages distincts contrôlent l’animation au démarrage et le mouvement des nœuds au repos. |
| **Graphiques** | Consultez les notes personnelles sous forme de graphiques, triez et filtrez les pays enregistrés et parcourez l’historique des ajouts et des retraits par date. Le compteur mondial couvre les 193 États membres de l’ONU et les deux États observateurs. |
| **Comparaison** | Comparez jusqu’à six pays selon 30 critères répartis en sept sections. Consultez la valeur publiée, son unité, son année et la couverture des données. Choisissez entre données, pondération égale et notes personnelles. Les classements sont provisoires quand la couverture est limitée et l’affichage distingue les scores proches. |
| **Étiquettes, tableau et favoris** | Utilisez des catégories de couleur, parcourez le tableau des pays enregistrés, filtrez ou triez les favoris. La comparaison et les favoris ont des commandes distinctes. |
| **Notes** | Rédigez des notes sur les pays avec du texte mis en forme, des images, des tableaux et des dessins. Écoutez les enregistrements déjà présents dans les notes ou restaurés depuis une sauvegarde. |
| **Espaces de travail** | Organisez des collections distinctes pour un déménagement, un voyage ou des études. Exportez une sauvegarde complète de l’atlas avec les espaces de travail, les notes sur les pays, l’audio, les comparaisons et les paramètres. |

## Captures d’écran

### Comparaison des pays

Statistiques publiées, notes personnelles et classement final de six pays.

[![Comparaison de l’Irlande, de l’Australie, des États-Unis, du Canada, du Japon et de la Nouvelle-Zélande](../screenshots/comparison-current.png)](../screenshots/comparison-current.png)

### Vue d’ensemble de l’atlas

Le graphe regroupe les pays et territoires enregistrés par étiquette et affiche les favoris et la note moyenne.

[![Graphe des pays et territoires étiquetés](../screenshots/overview.png)](../screenshots/overview.png)

### Diagramme en anneau des notes

Le diagramme affiche la note moyenne au centre et les notes par pays à côté. Les couleurs correspondent aux étiquettes.

[![Diagramme en anneau avec la note moyenne au centre et les notes par pays à côté](../screenshots/charts-ring.png)](../screenshots/charts-ring.png)

### Autres captures d’écran

| Historique des ajouts | Notes par pays |
| --- | --- |
| [![Ajouts et retraits quotidiens avec le total cumulé pour chaque date](../screenshots/charts-addition-timeline.png)](../screenshots/charts-addition-timeline.png) | [![Courbe des notes personnelles et des moyennes mobiles sur trois et sept pays](../screenshots/charts.png)](../screenshots/charts.png) |

| Graphique 3D des notes | Éditeur de notes |
| --- | --- |
| [![Graphique 3D des notes personnelles avec la liste des pays](../screenshots/charts-3d.png)](../screenshots/charts-3d.png) | [![Éditeur de notes sur les pays avec outils de mise en forme](../screenshots/notes-current.png)](../screenshots/notes-current.png) |

[Galerie des anciennes captures et des originaux](../screenshots/gallery.md)

## Données et stockage

- **Données sur les pays.** Le catalogue couvre 250 pays et territoires et inclut les fiches, les drapeaux et les frontières. Les fiches ont été vérifiées le 4 décembre 2026. [Audit des fiches de pays](../country-facts-audit.md)
- **Données de comparaison.** L’instantané du 5 décembre 2026 couvre 7 500 cellules pays–critère. Il contient 6 182 valeurs publiées, dont 5 373 admissibles aux scores individuels. Sur les 30 critères, 28 entrent dans le calcul et deux servent de référence. [Audit de la comparaison](../compare-verification/expansion.md) · [Méthodologie et API](../comparison-api.md)
- **Profils locaux.** Le lancement depuis le code source utilise le profil de navigateur actuel. Les paquets Windows utilisent `%APPDATA%\WorldAtlas` et conservent jusqu’à trois copies de Local Storage et IndexedDB dans `Backups`. Utilisez les commandes d’exportation et d’importation des espaces de travail pour transférer un atlas complet entre profils. [Guide Windows](../windows-desktop.md)
- **Réseau.** Les contours des pays, les drapeaux, le fond de carte de secours et les données personnelles enregistrées sont disponibles localement. Les tuiles détaillées, le géocodage, certaines informations sur les pays et l’actualisation des statistiques externes nécessitent une connexion à Internet. Les statistiques déjà récupérées restent soumises aux limites de disponibilité et d’ancienneté.

### Structure du projet

| Chemin | Contenu |
| --- | --- |
| `src/` | Interface React, carte MapLibre, visualisations D3 et éditeur de notes Tiptap |
| `server/` | API Node.js et Express, sources de comparaison et informations sur les pays |
| `desktop/` | Application Electron, empaquetage et vérifications sous Windows |
| `public/` et `country-data/` | Visuels, drapeaux, catalogue de pays et données cartographiques intégrées |
| `scripts/` et `tests/` | Outils de lancement, audits de données et tests automatisés |
| `docs/` | Guide Windows, captures d’écran, audits des sources et notes de performance |

Le stockage dans le navigateur ou dans le profil Electron est utilisé par défaut. La synchronisation PostgreSQL est disponible pour le mode web mono-utilisateur lorsqu’elle est configurée explicitement. [Guide Windows](../windows-desktop.md) · [Revue des interactions avec la carte](../map-interaction-review.md) · [Notes de performance](../performance-2026-11-26.md)

## Historique du développement

Le plus ancien commit conservé date du **21 octobre 2026**. Les journaux disponibles de World Atlas jusqu’au **2 janvier 2027** recensent environ **56 heures et 45 minutes** d’activité de Codex et **2 303 370 688 jetons**, pour un coût équivalent API estimé à **650,71 USD**. Ces chiffres concernent le développement. L’application fonctionne sans clé OpenAI ni téléchargement de modèle.

L’estimation actualisée pour un prestataire, à périmètre actuel, est de **565 à 980 heures**, soit **14 125 à 48 020 USD**. [Répartition par modèle, estimation de la charge et méthodologie](../development-history.md)

## Compilation et tests

Sous Windows x64 avec Node.js 24.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build:desktop
npm.cmd run dist:portable
node desktop/smoke.mjs release/WorldAtlas.exe
npm.cmd run dist:installer
.\desktop\verify-installer.ps1
```

Les fichiers générés se trouvent dans `dist/` et `release/`. Le workflow Windows de GitHub Actions compile à partir de `desktop/electron`. Les tags des versions commencent par `desktop-v`. [Guide de compilation et de signature](../windows-desktop.md)

Les drapeaux sont fournis par Flagpedia / Flagcdn et s’appuient sur les illustrations de Wikimedia Commons. [Illustrations des drapeaux et attribution](../flags.md)
