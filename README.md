# Traiteur Géraldine — prototype

Application web couvrant le flux complet de Traiteur Géraldine, de la demande client à la facturation : dossiers et devis, contrôles de prix et de faisabilité, affectations, plannings, fiche événement, modification de dernière minute, tableau de bord, facturation, absences, rapports, cuisine centrale, départs, matériel, achats. En local, il n’y a pas de compte à créer, pas de clé, pas de service externe ; la mise en ligne est décrite dans `docs/deploiement.md`. Toutes les données sont fictives.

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

| Rôle | E-mail | Accueil |
|---|---|---|
| Administrateur (CEO) | admin@demo.example.com | Tableau de bord de la semaine |
| Commercial | commercial@demo.example.com | Dossiers |
| RH et logistique | rh@demo.example.com | Affectations |
| Responsable cuisine | cuisine@demo.example.com | Production et achats |
| Maître d’hôtel | maitrehotel@demo.example.com | Mes événements |
| Responsable événementiel | evenementiel@demo.example.com | Suivi des événements |
| Employé terrain — chauffeur | chauffeur@demo.example.com | Ma tournée du jour |
| Employé terrain — cuisinier | cuisinier@demo.example.com | Plats à préparer |
| Employé terrain — serveur | serveur@demo.example.com | Mon planning |
| Employé terrain — flexi-job | flexi@demo.example.com | Mon planning |
| Facturation | facturation@demo.example.com | Facturation |

Le seed ajoute aussi du personnel fictif (`serveur2@…` à `serveur12@…`, `cuisinier2@…`, `chauffeur2@…`, `flexi2@…`, `maitrehotel2@…`, etc., même mot de passe) pour que les contrôles de faisabilité et les affectations aient un vrai vivier.

## Modules (par user story)
| Story | Écran | Rôles |
|---|---|---|
| US12 | Dossiers, devis | admin, commercial |
| US4B | Catalogue et prix, dérogations | admin, cuisine |
| US4A | Besoins, faisabilité, forçage du CEO (sur le dossier) | admin, commercial |
| US7 | Affectations, planning de la semaine | RH, admin |
| US5 | Mon planning (imprimable) | terrain, maître d’hôtel |
| US1 | Fiche événement simplifiée, démarrer / clôturer | tous (terrain : ses événements) |
| US6 | Modifier la commande, demandes de modification | commercial, admin |
| US10 | Tableau de bord | admin |
| US8 | Facturation : facture créée à la clôture, export CSV | facturation, admin |
| US3 | Mes absences, absences à valider | tous / RH |
| US2 | Rapport, incidents et photos | maître d’hôtel, responsable événementiel, CEO |
| US9 | Production et achats, bons de commande | cuisine, admin |
| V2 | Plats à préparer | cuisiniers, responsables |
| V2 | Départs du jour (listes cuisine et matériel), matériel à préparer | cuisine, logistique, responsables |
| V2 | Suivi des événements | responsable événementiel |
| V2 | Réglages | admin |

Une **cloche** (en-tête) affiche les notifications dans l’application (pas d’e-mail).

La page de connexion affiche toujours un bloc « Comptes de démonstration » (connexion en un clic).

**Changer de rôle en un clic** : en bas de la barre latérale (dans le menu sur mobile), juste au-dessus de « Se déconnecter », le menu « Changer de rôle » liste les comptes de démonstration (ex. « Commercial — Sophie ») ; un clic ouvre une vraie session de ce compte côté serveur (nouveau cookie), sans repasser par l’écran de connexion. Les droits de l’API sont exactement ceux du rôle choisi. Cette fonction est permanente (le projet est entièrement fictif) : il n’y a ni variable d’environnement ni mode démo à activer.

## Autres commandes
- `npm test` : tests des règles métier et des droits d’accès de l’API (Vitest).
- `npm run build` : compile le front pour vérification.
- `npm run test:e2e` : tests de bout en bout (Playwright) sur une **instance séparée** (version compilée, ports 5273 et 3101, base temporaire) ; ils génèrent les captures dans `docs/captures/` et vérifient, pour chaque page de chaque rôle (1440×900 et 390×844), que « Changer de rôle » et « Se déconnecter » restent visibles (`e2e/03-layout.spec.ts`). `E2E_COLORS=daltonien` refait les captures avec les couleurs adaptées. Première fois : `npx playwright install chromium`.

## Comment c’est fait
- **Front** : Vite + React + TypeScript + Tailwind, sur le port 5173.
- **API locale** : Node + Express dans `server/`, sur le port 3001 (accessible uniquement depuis votre machine). Mots de passe hachés (bcrypt), session par cookie `httpOnly`. Les droits d’accès sont vérifiés par le serveur, route par route : un employé de terrain ne reçoit jamais ni dossiers ni prix, même en appelant l’API directement.
- **Base** : SQLite (fichier `data/traiteur.db`, non versionné). Schéma en SQL portable dans `server/schema.sql`.

## Documentation
- `docs/data-model.md` : modèle de données et hypothèses
- `docs/ROADMAP.md` : phases et état
- `docs/hypotheses.md` : hypothèses prises et questions à poser au client
- `CLAUDE.md` : conventions du projet
- `docs/deploiement.md` : mise en ligne sur Render
