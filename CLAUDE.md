# Ancrage — notes pour Claude

## Vérifier dans le navigateur

Utiliser l'aperçu **`ancrage-demo`** (`.claude/demo.js`), pas `ancrage` (`serve.js`, port 8766) : celui-ci porte les vraies données locales de Mathieu, voire son compte synchronisé. Le serveur de démo ne sert qu'à ces vérifications ; Mathieu ne s'en sert pas.

- Origine à part (son propre port) : rien de ce qu'on y fait ne touche aux vraies données.
- L'appli s'y croit vendredi 10 h (de la semaine en cours ; le samedi et le dimanche, le vendredi précédent), puis l'horloge avance.
- Chaque chargement repart de zéro et ouvre l'espace « Démo » (51 tâches : terminées jusqu'à jeudi, aujourd'hui en cours, semaine suivante prévue, 4 non planifiées), à côté d'un « Principal » vide.
- `?keep` : garde ce que le chargement précédent a enregistré (vérifier qu'une modification survit au rechargement).
- `?empty` : repart de zéro sans l'espace Démo (premier lancement).

Les règles sans interface (migrations, fusion, répétitions…) se testent avec `npm test` ; les parcours de l'interface avec `npm run test:ui` (Chrome, serveur de démo lancé tout seul ; `npm install` une fois). Un nouveau comportement visible mérite son parcours dans `e2e/parcours.ui.js`.

Le widget Android (`android/`, voir README) : sa logique est dans `android/app/src/main/assets/widget.js`, testée par `npm test` ; le reste se vérifie en compilant (`cd android && ./gradlew assembleRelease`, SDK Android requis).
