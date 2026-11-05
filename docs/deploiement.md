# Déploiement sur Render

Un seul service web gratuit : le serveur Express sert l'API (`/api`) **et** l'interface (dossier `dist`). Données exclusivement fictives.

## Comment ça marche
- `npm run build` : vérifie les types (front et serveur) puis compile le front dans `dist/`.
- `npm start` : lance `server/start.ts` en mode production. Le serveur écoute sur `$PORT` et `0.0.0.0`, sert `dist/`, et renvoie `index.html` pour toute route qui ne commence pas par `/api` (liens directs et F5).
- `GET /api/health` : sonde de santé (sans session), utilisée par Render.
- Base SQLite : chemin donné par `DB_PATH` (`/tmp/traiteur.db` sur Render). Si la base est vide, le schéma est créé et le seed est lancé à chaque démarrage. **Voulu** : le disque gratuit est éphémère, les modifications faites en démo disparaissent à chaque redémarrage.
- Cookie de session `secure` en production, `trust proxy` activé (HTTPS de Render).
- Le développement local ne change pas : `npm run dev` (ports 5173 et 3001, base `data/traiteur.db`).

## Limites du plan gratuit
- Le service s'endort après environ 15 minutes sans visite ; le réveil prend environ une minute. L'interface affiche alors « Le serveur démarre, réessayez dans une minute » avec un bouton **Réessayer**.
- Les données de démonstration sont réinitialisées à chaque redémarrage.

## Tester la production en local
```
npm run build
$env:PORT=4000; $env:DB_PATH="$env:TEMP\traiteur-prod.db"; npm start   # PowerShell
```
Puis http://localhost:4000 (ne touche pas à `data/traiteur.db`).

## Publier le code sur GitHub (la CLI `gh` n'est pas installée ici)
Créez d'abord un dépôt public vide `traiteur-geraldine` sur https://github.com/new (sans README), puis :
```
git remote add origin https://github.com/<votre-compte>/traiteur-geraldine.git
git push -u origin main
```
`data/`, `.env` et `node_modules/` sont dans `.gitignore` et ne partent pas.

## Créer le service sur Render
1. https://render.com → connectez-vous avec GitHub.
2. **New +** → **Blueprint**.
3. Autorisez Render à lire le dépôt `traiteur-geraldine`, sélectionnez-le.
4. Render lit `render.yaml` (service `traiteur-geraldine`, plan Free, Frankfurt). Cliquez **Apply** / **Deploy Blueprint**.
5. Attendez la fin du build (quelques minutes), puis ouvrez l'adresse `https://traiteur-geraldine-xxxx.onrender.com` affichée en haut du service.
6. Connexion : bloc « Comptes de démonstration » de l'écran de connexion.

Chaque `git push` sur `main` redéploie automatiquement.
