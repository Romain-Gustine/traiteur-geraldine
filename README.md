# Traiteur Géraldine — prototype

Application web (navigateur) pour centraliser les demandes clients et préparer les devis. Toutes les données sont fictives.

## Ce qu’il faut avant de commencer
1. **Node.js 20 ou plus récent** : https://nodejs.org (vérifiez avec `node -v`).
2. **Un projet Supabase gratuit** (région Europe) : https://supabase.com.

## Installation pas à pas

### 1. Installer les dépendances
```bash
npm install
```

### 2. Renseigner les clés Supabase
Dans Supabase : *Project Settings → API*. Ouvrez le fichier **`.env.local`** (copiez `.env.example` s’il n’existe pas) et remplissez :

| Variable | Où la trouver | Usage |
|---|---|---|
| `VITE_SUPABASE_URL` et `SUPABASE_URL` | Project URL | Application et seed |
| `VITE_SUPABASE_ANON_KEY` | clé `anon` / publishable | Application (navigateur) |
| `SUPABASE_SERVICE_ROLE_KEY` | clé `service_role` / secret | **Seed uniquement.** Ne la partagez jamais, ne la mettez jamais dans une variable `VITE_`. |

`.env.local` est ignoré par git : vos clés ne partent pas dans le dépôt.

### 3. Créer les tables (migrations)
Deux options, au choix :

**Option A — éditeur SQL (la plus simple).** Dans Supabase : *SQL Editor → New query*. Copiez-collez, **dans l’ordre**, puis cliquez *Run* pour chacun :
1. `supabase/migrations/20260101000001_socle_profils_roles.sql`
2. `supabase/migrations/20260101000002_clients_produits_prix.sql`
3. `supabase/migrations/20260101000003_dossiers_devis.sql`

**Option B — CLI Supabase.** Installez la CLI (https://supabase.com/docs/guides/cli), puis :
```bash
npx supabase login
npx supabase link --project-ref <identifiant-du-projet>
npx supabase db push
```
L’identifiant du projet figure dans l’URL du tableau de bord Supabase.

### 4. Charger les données de démonstration
```bash
npm run seed
```
Crée les comptes de démo, ~15 clients, 18 produits et 8 dossiers fictifs. Vous pouvez le relancer sans créer de doublons.

### 5. Lancer l’application
```bash
npm run dev
```
Ouvrez http://localhost:5173.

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

En développement, la page de connexion propose aussi un bloc « Comptes de démonstration » (connexion en un clic). Il n’apparaît jamais en production.

## Autres commandes
- `npm test` : tests des règles métier (Vitest).
- `npm run build` : version de production (dossier `dist/`).

## Déploiement futur (Netlify)
`netlify.toml` est déjà prêt (commande de build et redirection pour les routes de l’application). Il faudra définir `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans les variables d’environnement Netlify. Ne mettez **jamais** la clé `service_role` sur Netlify.

## Documentation
- `docs/data-model.md` : modèle de données et hypothèses
- `docs/ROADMAP.md` : phases à venir
- `CLAUDE.md` : conventions du projet
