# Traiteur Géraldine — prototype

Application web pour centraliser les demandes clients et préparer les devis. **Tout tourne en local** : pas de compte à créer, pas de clé, pas de service externe. Toutes les données sont fictives.

## Prérequis
**Node.js 20 ou plus récent** (https://nodejs.org). Vérifiez avec `node -v`.

## Lancer l’application
```bash
npm install     # une seule fois
npm run dev
```
Puis ouvrez **http://localhost:5173**.

Au tout premier lancement, la base de données locale (`data/traiteur.db`) est créée et remplie automatiquement avec les données fictives (comptes, clients, catalogue, dossiers). Il n’y a rien d’autre à faire.

Pour tout arrêter : `Ctrl + C` dans le terminal.

## Repartir de zéro
Arrêtez d’abord `npm run dev`, puis :
```bash
npm run reset
```
La base est supprimée et recréée avec les données fictives d’origine.

## Comptes de démonstration
Mot de passe de tous les comptes : `Demo-2026!`

| Rôle | E-mail |
|---|---|
| Administrateur (CEO) | admin@demo.example.com |
| Commercial | commercial@demo.example.com |
| RH et logistique | rh@demo.example.com |
| Responsable cuisine | cuisine@demo.example.com |
| Maître d’hôtel | maitrehotel@demo.example.com |
| Employé terrain — chauffeur | chauffeur@demo.example.com |
| Employé terrain — cuisinier | cuisinier@demo.example.com |
| Employé terrain — serveur | serveur@demo.example.com |
| Employé terrain — flexi-job | flexi@demo.example.com |
| Facturation | facturation@demo.example.com |

La page de connexion affiche aussi, en mode développement uniquement, un bloc « Comptes de démonstration » (connexion en un clic).

## Autres commandes
- `npm test` : tests des règles métier et des droits d’accès de l’API (Vitest).
- `npm run build` : compile le front pour vérification.

## Comment c’est fait
- **Front** : Vite + React + TypeScript + Tailwind, sur le port 5173.
- **API locale** : Node + Express dans `server/`, sur le port 3001 (accessible uniquement depuis votre machine). Mots de passe hachés (bcrypt), session par cookie `httpOnly`. Les droits d’accès sont vérifiés par le serveur, route par route : un employé de terrain ne reçoit jamais ni dossiers ni prix, même en appelant l’API directement.
- **Base** : SQLite (fichier `data/traiteur.db`, non versionné). Schéma en SQL portable dans `server/schema.sql`.

## Documentation
- `docs/data-model.md` : modèle de données et hypothèses
- `docs/ROADMAP.md` : phases à venir
- `CLAUDE.md` : conventions du projet (dont la règle « local uniquement, pas de déploiement »)
