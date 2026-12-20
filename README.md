# Ancrage

Planificateur de la semaine de travail centré sur aujourd'hui : tâches par jour, mode focus, relances, tags, espaces de travail, export et import JSON.

L'application tient dans un seul fichier : [`ancrage.html`](ancrage.html).

## Utilisation

- **En ligne** : sur son propre projet Firebase (voir « Héberger sa propre instance » ci-dessous).
- **Sur mobile** : ouvrir l'adresse de son instance, puis « Installer l'application » (Chrome Android) ou Partager → « Sur l'écran d'accueil » (Safari iOS). L'application s'ouvre ensuite sans réseau grâce au service worker (`sw.js`).
- **En local** : ouvrir `ancrage.html` dans un navigateur (double-clic), ou lancer le serveur de test :

  ```bash
  node .claude/serve.js
  ```

  puis ouvrir http://localhost:8766.
- **Comme application** (Chrome, Edge) : depuis http://localhost:8766 ou un hébergement en `https://`, menu du navigateur → « Installer Ancrage ». Le manifeste et les icônes sont dans `manifest.webmanifest` et `icons/`.

Les tâches sont enregistrées dans le stockage local du navigateur. Pour les sauvegarder ou les passer d'un navigateur à l'autre : Paramètres → Données → Exporter (JSON) un espace au choix ou tous les espaces ; Importer dans l'espace affiché ou, pour un fichier de tous les espaces, dans les espaces du même nom.

## Héberger sa propre instance

Ancrage est fait pour Firebase Hosting, sur le projet Firebase de chacun : le compte (Google) et la synchronisation utilisent le projet qui héberge la page, sans rien modifier dans le code.

1. Créer un projet sur https://console.firebase.google.com, puis, dans ce projet :
   - **Authentication** → Méthode de connexion → activer **Google** ;
   - **Firestore Database** → créer la base (mode production : les règles d'Ancrage la ferment) ;
   - **Paramètres du projet** → Vos applications → ajouter une **application Web** (sa config est celle que sert `/__/firebase/init.json`).
2. Installer la CLI (`npm install -g firebase-tools`), se connecter (`firebase login`), puis, dans le dossier du dépôt, choisir le projet (crée `.firebaserc`, ignoré par git) :

   ```bash
   firebase use --add
   ```
3. Publier l'appli et les règles :

   ```bash
   firebase deploy --only hosting,firestore:rules
   ```

   L'appli est en ligne sur `https://<projet>.web.app`. Pour un autre domaine : Hosting → Ajouter un domaine personnalisé, puis l'ajouter aussi dans Authentication → Paramètres → Domaines autorisés.

**Publication automatique** (facultatif), pour un dépôt GitHub à soi : dans Settings → Secrets and variables → Actions, ajouter la variable `FIREBASE_PROJECT_ID` (l'identifiant du projet) et le secret `FIREBASE_SERVICE_ACCOUNT` (la clé JSON d'un compte de service du projet ; `firebase init hosting:github` la crée). Chaque push sur `main` publie alors l'appli ([`firebase-hosting-merge.yml`](.github/workflows/firebase-hosting-merge.yml), après les tests) et, s'il les modifie, les règles ([`firestore-rules.yml`](.github/workflows/firestore-rules.yml)). Sans ces réglages, seuls les tests tournent.

**Le compte en local** : `node .claude/serve.js` sert aussi `__/firebase/init.json` s'il existe dans le dossier du dépôt (ignoré par git). Y copier la config de l'application Web du projet (`{ "apiKey": …, "authDomain": …, "projectId": …, "appId": … }`) : la connexion fonctionne alors sur http://localhost:8766 (`localhost` est un domaine autorisé par défaut).

## Menu ⋯ et paramètres

- **Menu ⋯** (accès rapide) : le compte (adresse et état de la synchronisation ; un clic ouvre Paramètres → Compte, ou la connexion Google sans compte), mode sombre, Aide (sur téléphone), « Gérer les tags » (la page de l'espace affiché dans les paramètres, ouverte sur ses tags), Paramètres.
- **Paramètres** (`P`, ou menu ⋯) : une fenêtre en deux colonnes, les rubriques à gauche, la rubrique choisie à droite ; la dernière rubrique ouverte revient à l'ouverture suivante. Sur téléphone, la liste des rubriques en plein écran, puis la rubrique touchée (‹ pour revenir).
  - *Compte* : connexion / déconnexion, état de l'enregistrement, taille des données (sur les 1 000 Ko qu'accepte le compte), suppression du compte (confirmée dans la rubrique).
  - *Données* : export, import (le fichier choisi, puis le mode), création de l'espace Démo.
  - *Espaces* : une entrée par espace (pastille de sa couleur, œil sur l'espace affiché), puis « Nouvel espace ». La page d'un espace, affiché ou non : nom, couleur, week-end, tâches non planifiées (désactivé par défaut), ses tags (renommer, couleur, fusion, suppression), sa suppression (confirmée dans la page ; impossible pour le dernier espace) et « Ouvrir cet espace » pour les autres. « Gérer les tags » dans le choix du tag d'une tâche ouvre la page de l'espace affiché, sur ses tags.
- **Aide** (bouton ? à côté de ⋯ sur ordinateur, menu ⋯ sur téléphone) : présentée comme les paramètres, les rubriques à gauche (Souris et tactile, Clavier, Règles, Espaces, Compte), la rubrique choisie à droite ; la dernière ouverte revient à l'ouverture suivante. Sur téléphone, la liste des rubriques, puis la rubrique touchée.

## Espaces de travail

Chaque espace a ses propres tâches, tags et règles de répétition : rien ne passe de l'un à l'autre (vues, filtres et recherche ne portent que sur l'espace affiché ; les tags de chaque espace se gèrent depuis sa page des paramètres).

- **Créer, gérer** : Paramètres → l'espace, ou Nouvel espace (aussi en bas du sélecteur) : nom, couleur, réglages « Afficher le week-end » et « Tâches non planifiées » propres à chaque espace, suppression (confirmée ; impossible pour le dernier espace). Les données d'avant les espaces forment le premier, « Principal », qu'on peut renommer.
- **Changer d'espace** : dès deux espaces, le nom de l'espace affiché apparaît à côté du logo (à sa place sous 1 100 px de large) et un liseré de sa couleur court en haut de la fenêtre ; un clic ouvre la liste, `W` aussi, `1` à `9` ouvrent directement un espace (sur n'importe quel clavier, AZERTY compris). Changer d'espace ferme ce qui appartenait au précédent, son « Annuler » compris.
- **Déplacer une tâche** : son détail → « Déplacer vers… ». Son tag la suit (celui du même nom dans l'espace d'arrivée, sinon une copie, qui garde sa couleur si elle y est libre) ; une tâche récurrente emporte sa règle et toutes ses occurrences.
- **Export / import** : un fichier d'un espace (format 2) va dans l'espace affiché ; un fichier de tous les espaces (format 3 : `spaces`, un bloc par espace avec nom, couleur, week-end, tâches non planifiées, tags, tâches et répétitions) s'ajoute aux espaces du même nom, créés s'il le faut, ou les remplace tous. Nom du fichier : `AAAA-MM-JJ-espace.json` (ex. `2026-10-02-perso.json`) pour un espace, `AAAA-MM-JJ-utilisateur.json` pour tous (l'adresse du compte connecté avant le @, ex. `2026-10-02-prenom-nom.json` ; sans compte, `2026-10-02-ancrage.json`).
- **Retenus par ce navigateur**, pour chaque espace : filtre de tag, groupes repliés, dernier tag utilisé ; et l'espace ouvert en dernier.

## Compte et synchronisation

Menu ⋯ → « Se connecter avec Google » (ou Paramètres → Compte) : les tâches suivent le compte sur tous les appareils (instance hébergée sur Firebase, ou `localhost` avec la config du projet, voir plus bas ; pas en fichier ouvert localement, où l'entrée du menu n'apparaît pas et la rubrique Compte le signale).

- **Authentification** : Firebase Authentication, fournisseur Google (à activer dans la console du projet). La config web du projet n'est pas dans le code : l'appli la lit à l'adresse `/__/firebase/init.json`, que Firebase Hosting sert pour le projet qui l'héberge. Ailleurs, l'appli fonctionne sans compte.
- **Données** : Cloud Firestore, un document par compte, `users/{uid}`, qui contient tout l'état de l'appli en JSON (le même que dans `localStorage` : `{ v, spaces, data, gone }`, la liste des espaces et, pour chacun, ses tags, tâches et règles), plus `rev` (date de l'envoi), `by` (onglet auteur) et `updatedAt`.
- **Règles** : [`firestore.rules`](firestore.rules). Chacun ne lit et n'écrit que son document, dont la forme et la taille (< 1 Mo) sont vérifiées. À publier après modification :

  ```bash
  firebase deploy --only firestore:rules
  ```

  ou, automatiquement, à chaque push sur `main` qui modifie `firestore.rules` ([`.github/workflows/firestore-rules.yml`](.github/workflows/firestore-rules.yml), mêmes réglages que l'hébergement).
- **Synchronisation** : le navigateur garde sa copie (appli instantanée, hors ligne) ; chaque enregistrement part vers le compte après une courte pause ; un changement venu d'un autre appareil arrive en direct. Les copies ne se remplacent pas, elles se **fusionnent tâche par tâche** (de même pour les tags et les règles de répétition) :
  - chaque élément porte la date de sa dernière modification (`mt`), posée à l'enregistrement pour ce qui a changé ; un élément supprimé laisse une trace (`gone`, gardée 60 jours) ;
  - pour chaque élément, la version la plus récente est gardée, sauf s'il a été supprimé après ; des changements faits séparément sur deux appareils, même hors ligne, sont donc tous conservés ;
  - l'envoi se fait dans une transaction Firestore : la copie du compte est relue et fusionnée au moment d'écrire, rien de ce qu'un autre appareil vient d'envoyer n'est perdu ;
  - « Annuler » compte comme une modification récente : il l'emporte sur le changement annulé, même déjà parti vers le compte ;
  - les espaces se fusionnent de même : leurs réglages (nom, couleur, week-end, tâches non planifiées) comme un élément, leurs tâches, tags et règles espace par espace ; un espace supprimé laisse une trace, et revient, avec son contenu, si un autre appareil l'a modifié après la suppression ;
  - la même fusion sert entre deux onglets ouverts.

  À la connexion, les deux copies sont fusionnées. Seule exception : la première fois qu'un navigateur rencontre un compte et que chacun a ses propres tâches, on choisit entre les deux réunies (proposé par défaut), celles du compte, ou celles du navigateur.

  **Limites connues** :
  - *Même tâche modifiée sur deux appareils sans synchronisation entre les deux* : seule la version la plus récente est gardée, en entier (pas de fusion champ par champ).
  - *Tâche récurrente en double* : si la même occurrence est terminée sur deux appareils sans synchronisation entre les deux, chacun crée l'occurrence suivante, et les deux apparaissent. Il suffit de supprimer l'une des deux.
  - *Appareil resté hors ligne plus de 60 jours* : les traces de suppression étant oubliées, une tâche supprimée ailleurs entre-temps peut réapparaître.
  - *Horloges* : les dates de modification viennent de l'horloge de chaque appareil ; un appareil très en avance ou en retard peut faire gagner ou perdre une modification faite au même moment ailleurs.
  - *Tâche déplacée et modifiée ailleurs* : une tâche déplacée vers un autre espace sur un appareil, et modifiée entre-temps sur un autre appareil sans synchronisation entre les deux, apparaît dans les deux espaces. Il suffit de supprimer l'une des deux.
  - *Taille* : tous les espaces tiennent dans le même document, limité à 1 Mo. Paramètres → Compte affiche la taille des données (en rouge dès 80 %, avec quoi faire) ; au-delà de la limite, rien n'est envoyé et l'état devient « Compte plein : enregistré dans ce navigateur seulement ».
  - *Mise à jour* : un appareil sur une version antérieure à la fusion envoie des copies entières et peut écraser des changements. Les versions récentes s'arrêtent d'elles-mêmes devant des données plus récentes (voir « Version des données ») : après une publication, ouvrir l'appli une fois sur chaque appareil pour qu'il se mette à jour. La toute première synchronisation après cette mise à jour décide comme l'ancienne version (copie du compte si rien n'a changé ici, sinon choix), les anciennes copies n'ayant pas de dates.
- **Version des données** : l'état porte un numéro de version (`v`). Une copie enregistrée par une version plus ancienne d'Ancrage (navigateur, autre onglet ou compte) est mise à jour étape par étape (`migrate`, script `ancrage-core`). Une copie venue d'une version plus récente est affichée, mais rien n'est enregistré ni envoyé au compte par-dessus : un bandeau invite à recharger la page. La version 6 introduit les espaces : les données d'avant deviennent l'espace « Principal », avec le réglage de week-end du navigateur qui fait la mise à jour ; deux appareils qui la font chacun de leur côté obtiennent le même espace. La version 8 introduit les tâches non planifiées (`unplanned: true`) : rien ne change dans les données d'avant ; une tâche non planifiée garde une date, ignorée, pour qu'une version antérieure l'affiche comme une tâche à faire ordinaire au lieu d'échouer.
- **Déconnexion** : les tâches restent dans le navigateur. **Supprimer mon compte** (Paramètres → Compte) efface le document et le compte, pas la copie locale.
- Le code est le module en fin de `ancrage.html` ; il échange avec l'appli via `window.ancrageData`.

## Tests

Les règles de l'appli (dates, week-end, jour où une tâche s'affiche, tâches non planifiées, changements d'état, récurrence, couleurs des tags, version des données, fusion des copies, espaces et déplacement d'une tâche) sont regroupées dans le script `ancrage-core` de `ancrage.html`, sans accès à la page, à l'horloge ni aux données. [`test/core.test.js`](test/core.test.js) les lit directement dans ce fichier et les vérifie avec Node (18 ou plus, aucune dépendance) :

```bash
npm test
```

**Parcours de l'interface** ([`e2e/parcours.ui.js`](e2e/parcours.ui.js)) : dans Chrome, sur le serveur de démo (`.claude/demo.js`, lancé sur un port libre ; espace Démo, un vendredi à 10 h, sans toucher aux vraies données) : chargement, nouvelle tâche (et après rechargement), cocher, recherche, glisser-déposer vers un autre jour, supprimer puis Annuler, premier lancement, téléphone, taille des données. Chaque parcours échoue aussi sur une erreur JavaScript de la page. `playwright-core` (seule dépendance, de développement) pilote le Chrome installé, sans télécharger de navigateur ; un autre Chrome ou Chromium : variable `CHROME_PATH`.

```bash
npm install
npm run test:ui
```

GitHub Actions les lance à chaque push sur `main` et sur chaque pull request ; la publication n'a lieu que s'ils passent.

## Fonctionnalités

- Vues Adaptatif (sur ordinateur : la veille, aujourd'hui et les 3 jours suivants ; sur petit écran : aujourd'hui et les 3 suivants) et Semaine (lundi–vendredi), plus Backlog dans les espaces qui activent les tâches non planifiées ; la dernière choisie est retenue pour chaque espace, dans ce navigateur
- Vue Backlog (bouton à côté de Semaine, menu ⋯ sur téléphone, ou `B`, qui ramène ensuite à la vue d'avant) : tout ce qui reste à faire, en une colonne, en deux blocs. D'abord « Planifiées », qui se replie par son en-tête (replié au départ ; le choix est retenu pour chaque espace) : les tâches à faire, en cours et en attente, par jour (à partir d'aujourd'hui, où vont les tâches en retard ; aujourd'hui et les 3 jours suivants toujours, même vides ; au-delà, les jours sans tâche n'apparaissent pas ; un intertitre par semaine). Puis « Non planifiées », le contenu du volet posé dans la page, toujours déplié : la vue est faite pour elles. En tête, leur répartition par tag (une barre aux couleurs des tags et sa légende, le plus chargé d'abord, « Sans tag » en dernier) ; un clic sur un tag filtre dessus, un second retire le filtre. Les cartes y sont neutres, le tag en liseré de sa couleur à gauche et en étiquette (son nom) à droite ; sur ordinateur, un clic sur les mots du titre le modifie sur place, comme dans la colonne d'aujourd'hui ; le glisser-déposer (d'un bloc à l'autre, vers un jour affiché, pour classer), la sélection, le clic droit et les filtres de tag marchent comme dans les autres vues ; ↑ / ↓ parcourent toute la liste, `U` va à la première tâche non planifiée. Pas de navigation par jour ou par semaine ni de mode focus. Désactiver les tâches non planifiées d'un espace en retire la vue (on revient à Adaptatif)
- Espaces de travail : chacun ses tâches, tags et répétitions (voir plus haut)
- Réglage « Afficher le week-end » (Paramètres, page de l'espace ; propre à chaque espace) : samedi et dimanche dans les deux vues, comme les autres jours. Désactivé, les tâches datées d'un week-end gardent leur date et s'affichent le lundi suivant ; le samedi et le dimanche, c'est le lundi qui tient lieu d'aujourd'hui (colonne surlignée, progression, focus)
- Un long texte collé dans l'intitulé d'une nouvelle tâche (« Nouvelle tâche » ou l'ajout rapide en bas d'une colonne) : plusieurs lignes, ou plus de 80 caractères. L'intitulé reçoit sa première ligne, coupée à un mot avec « … » si elle est trop longue, et la note le texte complet (ajouté à la note déjà tapée ; 2 000 caractères au plus). Dans « Nouvelle tâche », les deux se voient avant d'enregistrer ; dans l'ajout rapide, un message le dit
- États : à faire, en cours, en attente, terminé ; compteurs de jours. Décocher une tâche terminée la remet à faire, quel que soit son état d'avant (en cours, en attente)
- Tâches non planifiées (réglage de chaque espace, désactivé par défaut : Paramètres → l'espace → « Tâches non planifiées » ; activé pour l'espace Démo) : des tâches à faire sans jour, dans un volet ouvert par le bouton « Non planifiées » (à côté de « Ajouter », avec leur nombre) ou `U`. Sur ordinateur et tablette, c'est un tiroir posé au-dessus des jours, le long du bord droit de la fenêtre, sans voile : les jours restent à portée. Pendant qu'on glisse une tâche, il se replie en une bande « Déposer ici pour retirer du planning » (et se déplie sous le pointeur), pour que les jours qu'il couvrait restent des cibles. Sur téléphone, il monte du bas de l'écran. On le ferme par ✕, `U` ou Échap ; il est fermé à chaque chargement et changement d'espace. En tête, comme dans la vue Backlog, la répartition de ses tâches par tag (un clic sur un tag filtre dessus). On y entre :
  - en glissant une tâche à faire dans le volet (seule ou avec d'autres sélectionnées) ;
  - par Date → « Non planifiée » (clic droit) ;
  - par ✕ à côté du jour (création, détail) ;
  - par « Ajouter une tâche » en bas du volet.

  En vue Backlog, « Nouvelle tâche » (+ Ajouter, touche A) s'ouvre non planifiée. Une tâche non planifiée n'a ni deadline ni répétition (champs grisés) : retirer le jour d'une tâche qui en a une est refusé, avec un message qui dit quoi retirer d'abord. On la planifie en la glissant vers un jour, par Date, en touchant « Non planifiée » dans son détail, ou par l'icône calendrier de sa carte (aujourd'hui) ; la corbeille, à côté (au survol, sur ordinateur), la supprime, annulable depuis le message. Passée en cours, en attente ou terminée, elle va sur aujourd'hui. Ordre manuel : glisser pour classer. Recherche : « Non planifiée » à la place du jour, après les tâches datées ; Entrée ouvre le volet sur elle. Export : `date: null` (un fichier ainsi fait les réimporte non planifiées). Désactiver le réglage remet les tâches non planifiées de l'espace dans les jours, à leur ancien jour (aujourd'hui au plus tôt) ; un espace où il est désactivé ne garde aucune tâche non planifiée (une venue d'un autre appareil y redevient ordinaire)
- Deadline sur une tâche (n'importe quelle date), pastille rouge en cas de retard. « Jour J » (à côté du champ Deadline, dans « Nouvelle tâche » et le détail) ou « Rappel le jour même » (clic droit) la fixe au jour de la tâche : un rappel ce jour-là. Au clic droit, l'entrée devient « Retirer la deadline » quand la tâche en a une ; ni l'un ni l'autre pour une tâche récurrente ou non planifiée
- Barre de progression sur aujourd'hui, carte « Journée bouclée » quand tout est terminé
- Mode focus (icône plein écran ⛶ dans l'en-tête d'aujourd'hui, ou `F` ; pas en vue Backlog) : les tâches d'aujourd'hui une à une, en plein écran, la page cachée. La file : celles en cours puis à faire, dans l'ordre de la colonne (quel que soit le filtre de tag ; ni en attente ni terminées). La tâche affichée passe en cours. En haut, le jour, la position (« 3 / 11 ») et une barre d'un segment par tâche ; sur la carte, le tag, l'état, la deadline, la note, le lien et l'adresse, les sous-tâches à cocher sur place ; en dessous, la suivante (« Ensuite »). Actions, chacune annulable depuis le message :
  - « Terminé » (`Entrée`) : la tâche est cochée, la suivante arrive (et passe en cours) ;
  - « Plus tard » : de nouveau à faire, en bas des tâches à faire du jour ;
  - « En attente » ; « Demain » (« Lundi » le vendredi quand le week-end est masqué), accolé à « Plus tard » en un bouton en deux parties : la reporter au jour suivant ;
  - un clic (ou un toucher) sur le titre ou l'en-tête de la carte, ou `Espace`, ouvre le détail par-dessus ;
  - la note se modifie sur place (`N`, ou un clic dessus ; « + Ajouter une note » sans note) : enregistrée au fil de la frappe, `Échap` ou un clic ailleurs termine ;
  - « + Ajouter » (`A`), en haut, comme dans la page : la même « Nouvelle tâche », par-dessus ; fermée, on revient à la tâche.

  `←` / `→` (ou un clic sur « Ensuite ») montrent les autres tâches de la file sans rien changer ; « Commencer celle-ci » (`Entrée`) en fait la tâche en cours, celle qu'on quitte revient à faire, à sa place, si c'est le mode focus qui l'avait mise en cours. `Échap` revient d'abord à la tâche en cours, puis quitte (comme ✕ ou `F`) ; les tâches mises en cours le restent. File vide : « Journée bouclée », et s'il reste des tâches en attente aujourd'hui, la proposition de les voir (« Voir les N tâches en attente », `Entrée`) : une à une de la même façon, avec « Toujours en attente » (`Entrée`, la suivante), « Reprendre » (en cours : la revue s'arrête, c'est la tâche à faire maintenant), « Relancer » (une nouvelle tâche de relance, comme depuis la carte) et « Terminé » ; `Échap` arrête la revue. Une fois passées en revue, « Quitter » vient d'abord et « Revoir » reste proposé. Au doigt (téléphone, tablette), glisser la carte vers la gauche ou la droite fait comme `→` / `←` : la tâche suivante ou la précédente, sans rien changer (au bout de la file, la carte résiste ; un glissement vertical fait défiler). « Ensuite », juste sous la carte, montre la suivante. Ouvert, il est retenu dans ce navigateur pour chaque espace, avec sa tâche : une page rechargée le même jour (mise à jour, téléphone sorti de veille) le rouvre ; quitté, il ne revient plus. Sur téléphone, la tâche est au milieu de l'écran et les boutons en bas
- Trier par tag (bouton à lignes dans l'en-tête d'aujourd'hui et dans celui des non planifiées, volet ou vue Backlog ; dès qu'il y a au moins 2 tags) : un tri ponctuel, qui regroupe les tâches par tag (le plus chargé d'abord, « Sans tag » en dernier ; dans un même tag, l'ordre d'avant ; chaque groupe d'état à part). Rien n'est retenu : c'est ensuite l'ordre manuel, une tâche ajoutée ou glissée va là où on la met. Annulable depuis le message
- Relances depuis une tâche en attente
- Adresse et lien d'une tâche (un de chaque au plus) : dans le détail et « Nouvelle tâche », sous la note. Vides, ils sont cachés : « + Adresse » et « + Lien » (à côté de « + Sous-tâche », dans cet ordre) ouvrent leur ligne ; laissée vide, elle se referme. ↗ ouvre l'adresse dans Google Maps ou le lien. Un lien tapé sans `https://` (`www.site.fr`, `site.fr/page`) est complété ; ce qui n'en est pas un (espaces, pas de point, autre protocole) s'affiche en rouge et n'est pas gardé (« Nouvelle tâche » reste ouverte en le disant). Ils s'affichent sous l'intitulé des cartes et en mode focus, et suivent la tâche (Dupliquer, répétition, Déplacer vers…, synchronisation, export) ; la recherche les trouve. La note n'est plus que du texte. Les données d'avant (version 8 et moins, et les exports d'avant) passent par une migration : la ligne 📍 de la note devient l'adresse, le premier lien devient le lien et quitte la note s'il était seul sur sa ligne (dans une phrase, la phrase reste)
- Détail d'une tâche et « Nouvelle tâche », de haut en bas : l'intitulé en titre (modifiable sur place, il passe à la ligne ; Entrée enregistre et ferme), l'état sur une ligne, les propriétés en liste (Jour, Tag, Répéter, Deadline : le nom à gauche, la valeur à droite, grisée quand rien n'est choisi, « Aucune » pour la deadline ; un clic sur une date ouvre le calendrier), puis la note et ses sous-tâches, l'historique en petit. Dupliquer, Déplacer vers…, Créer une relance et Supprimer sont dans le menu ⋯ du détail
- Sous-tâches (Nouvelle tâche, détail, sous la note) : « + Sous-tâche » (à côté de « Adresse »), puis Entrée pour la suivante ; le bloc n'apparaît qu'avec au moins une sous-tâche ; Retour arrière dans une sous-tâche vide ou × la retire. Elles se cochent une à une ; la carte d'une tâche ouverte affiche le compte (« 2/5 », grisé quand tout est fait). La recherche trouve leur texte ; une tâche récurrente les reprend, décochées, à l'occurrence suivante ; elles suivent la tâche (synchronisation, export, déplacement vers un autre espace). Jusqu'à 50 par tâche, enregistrées dans la tâche (`subs`)
- Tags : filtres, couleurs, anciens tags, gestion (renommer, fusionner, supprimer)
- Recherche (loupe ou `S`) dans l'intitulé, la note et le tag de toutes les tâches, sans tenir compte des accents ; à venir d'abord, puis terminées. Entrée ou un clic amène à la tâche sans changer de vue (en Semaine sa semaine, en Adaptatif son jour, son groupe déplié) et ouvre son détail ; en Backlog, une tâche terminée ou passée ouvre seulement son détail
- Glisser-déposer (une tâche tenue contre le bord gauche ou droit de la fenêtre fait défiler les jours, ou les semaines en vue Semaine), raccourcis clavier, mode sombre
- Sur ordinateur, lasso depuis un espace vide (Maj ajoute, Ctrl / ⌘ + clic ajoute ou retire une tâche, Échap désélectionne) : les tâches sélectionnées se glissent ensemble vers un autre jour, chacune en fin de son groupe, ou entre deux tâches : celles du même groupe s'y placent à la suite, dans l'ordre où elles s'affichaient (y compris pour réordonner dans la journée), les autres vont en fin de leur groupe ; celles qui ne peuvent pas y aller (en cours, en attente, ou non terminée vers un jour passé) restent en place. Un clic droit sur l'une d'elles ouvre le menu du groupe : état, tag, date et suppression pour toutes (avec « Annuler »)
- Export et import JSON, d'un espace ou de tous
- Compte Google facultatif : mêmes espaces et tâches sur tous les appareils
- Paramètres → Données → « Créer l'espace Démo » : deux semaines de tâches fictives, et quelques non planifiées, dans un espace à part ; on s'en défait en supprimant l'espace

## Licence

Code publié sous licence MIT : voir [`LICENSE`](LICENSE).

Claudé par Mathieu Ney.
