# Ancrage

Planificateur de la semaine de travail centré sur aujourd'hui : tâches par jour, mode focus, relances, tags, export et import JSON.

L'application tient dans un seul fichier : [`ancrage.html`](ancrage.html).

## Utilisation

- **En ligne** : https://ancrage-tasks.web.app (Firebase Hosting), aussi publiée comme artefact claude.ai.
- **Sur mobile** : ouvrir l'adresse ci-dessus, puis « Installer l'application » (Chrome Android) ou Partager → « Sur l'écran d'accueil » (Safari iOS). L'application s'ouvre ensuite sans réseau grâce au service worker (`sw.js`).
- **En local** : ouvrir `ancrage.html` dans un navigateur (double-clic), ou lancer le serveur de test :

  ```bash
  node .claude/serve.js
  ```

  puis ouvrir http://localhost:8766.
- **Comme application** (Chrome, Edge) : depuis http://localhost:8766 ou un hébergement en `https://`, menu du navigateur → « Installer Ancrage ». Le manifeste et les icônes sont dans `manifest.webmanifest` et `icons/`.

Publier une nouvelle version (config dans `firebase.json` et `.firebaserc`) : automatique à chaque push sur `main`, merge d'une pull request compris (GitHub Actions, [`.github/workflows/firebase-hosting-merge.yml`](.github/workflows/firebase-hosting-merge.yml), secret `FIREBASE_SERVICE_ACCOUNT_ANCRAGE_TASKS`). Le workflow peut aussi être relancé depuis l'onglet Actions. À la main :

```bash
firebase deploy --only hosting
```

Les tâches sont enregistrées dans le stockage local du navigateur. Pour les sauvegarder ou les passer d'un navigateur à l'autre : menu ⋯ → Exporter / Importer (JSON).

## Compte et synchronisation

Menu ⋯ → « Se connecter avec Google » : les tâches suivent le compte sur tous les appareils (version en ligne ou `localhost` ; pas dans l'artefact claude.ai ni en fichier ouvert localement, où l'entrée n'apparaît pas).

- **Authentification** : Firebase Authentication, fournisseur Google (activé dans la console du projet `ancrage-tasks`).
- **Données** : Cloud Firestore, un document par compte, `users/{uid}`, qui contient tout l'état de l'appli en JSON (le même que dans `localStorage`), plus `rev` (date de la version), `by` (onglet auteur) et `updatedAt`.
- **Règles** : [`firestore.rules`](firestore.rules). Chacun ne lit et n'écrit que son document, dont la forme et la taille (< 1 Mo) sont vérifiées. À publier après modification :

  ```bash
  firebase deploy --only firestore:rules
  ```

  (le workflow GitHub ne publie que l'hébergement).
- **Synchronisation** : le navigateur garde sa copie (appli instantanée, hors ligne) ; chaque enregistrement part vers le compte après une courte pause ; un changement venu d'un autre appareil arrive en direct. La dernière modification l'emporte. À la connexion, si le compte et le navigateur ont chacun leurs propres tâches, on choisit lesquelles garder.
- **Version des données** : l'état porte un numéro de version (`v`). Une copie enregistrée par une version plus ancienne d'Ancrage (navigateur, autre onglet ou compte) est mise à jour étape par étape (`migrate`, script `ancrage-core`). Une copie venue d'une version plus récente est affichée, mais rien n'est enregistré ni envoyé au compte par-dessus : un bandeau invite à recharger la page.
- **Déconnexion** : les tâches restent dans le navigateur. **Supprimer mon compte** (menu ⋯) efface le document et le compte, pas la copie locale.
- Le code est le module en fin de `ancrage.html` ; il échange avec l'appli via `window.ancrageData`.

## Tests

Les règles de l'appli (dates, week-end, jour où une tâche s'affiche, changements d'état, récurrence, couleurs des tags) sont regroupées dans le script `ancrage-core` de `ancrage.html`, sans accès à la page, à l'horloge ni aux données. [`test/core.test.js`](test/core.test.js) les lit directement dans ce fichier et les vérifie avec Node (18 ou plus, aucune dépendance) :

```bash
npm test
```

Le workflow de publication lance ces tests d'abord : rien n'est publié si l'un d'eux échoue.

## Fonctionnalités

- Vues Adaptatif (autour d'aujourd'hui) et Semaine (lundi–vendredi)
- Réglage « Afficher le week-end » (menu ⋯) : samedi et dimanche dans les deux vues, comme les autres jours. Désactivé, les tâches datées d'un week-end gardent leur date et s'affichent le lundi suivant ; le samedi et le dimanche, c'est le lundi qui tient lieu d'aujourd'hui (colonne surlignée, progression, focus)
- États : à faire, en cours, en attente, terminé ; compteurs de jours
- Deadline sur une tâche (n'importe quelle date), pastille rouge en cas de retard
- Mode focus sur aujourd'hui, barre de progression, carte « Journée bouclée » quand tout est terminé
- Relances depuis une tâche en attente
- Tags : filtres, couleurs, anciens tags, gestion (renommer, fusionner, supprimer)
- Recherche (loupe ou `S`) dans l'intitulé, la note et le tag de toutes les tâches, sans tenir compte des accents ; à venir d'abord, puis terminées. Entrée amène à la tâche (sa semaine, son groupe déplié), Maj + Entrée ouvre son détail
- Glisser-déposer, raccourcis clavier, mode sombre
- Export et import JSON
- Compte Google facultatif : mêmes tâches sur tous les appareils
- Aide → « Générer des exemples » : deux semaines de tâches fictives ajoutées aux siennes, qu'une bannière permet de garder ou d'effacer

Claudé par Mathieu Ney.
