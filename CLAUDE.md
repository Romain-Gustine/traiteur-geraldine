# Traiteur Géraldine — prototype

Prototype d’application web pour Traiteur Géraldine, entreprise familiale belge de traiteur et d’organisation d’événements (buffets, mariages, événements d’entreprise, livraison ; 2 à 1000 couverts, jusqu’à 7 événements par week-end). Projet de Master Business Analyst : le code doit rester **lisible et explicable**, et chaque règle métier **traçable vers une user story**.

Sources : `docs/User stories (1).docx` (backlog), `docs/ROADMAP.md` (phases), `docs/data-model.md` (modèle de données et hypothèses).

## Règles de travail
- **Local uniquement, pas de déploiement.** Tout tourne sur la machine de l’utilisateur, sans clé, sans compte externe et sans action manuelle. Ne jamais proposer ni préparer de service hébergé (Supabase, Netlify, etc.) et ne pas toucher à `netlify.toml` : l’utilisateur s’occupera de la publication lui-même, plus tard.
- **Environnement de l’utilisateur** : `npm run dev` tourne en permanence (ports 5173 et 3001, base `data/traiteur.db`). Pour tes tests, utilise une **instance séparée sur d’autres ports avec une base temporaire** ; ne fais **jamais** `npm run reset` sur sa base ; **préviens-le en fin de phase** si un changement de schéma impose un reset.
- **Une user story par session.** Implémenter uniquement la phase demandée, puis **s’arrêter** et fournir : commande de lancement, adresse, comptes de démo, checklist de test manuel, questions ouvertes. Ne pas commencer la phase suivante.
- Tester soi-même avant de rendre la main : lancer l’application, passer par l’API réelle, lancer Vitest.

## Stack
Front : Vite + React + TypeScript + Tailwind CSS (v4) + React Router. Back : serveur Node (Express) dans `server/` + base **SQLite** locale (`better-sqlite3`, fichier `data/traiteur.db` ignoré par git). Tests : Vitest.

Commandes : `npm run dev` (API + front, crée et remplit la base au premier lancement), `npm run reset` (repart de zéro ; arrêter `npm run dev` avant), `npm test`, `npm run build`.
Adresses : front http://localhost:5173, API http://127.0.0.1:3001 (le front relaie `/api` via Vite).

## Architecture
- `src/domain/` : règles métier **pures** (sans React ni accès base/réseau), testées. Chaque fonction cite sa US en commentaire (`// US12-2`). Statuts isolés dans `statuses.ts`. Ces règles sont aussi importées par le serveur (une seule source de vérité).
- `src/data/` : seule couche qui appelle l’API (`http.ts` + un fichier par entité). Pour changer de serveur ou de base, on ne touche que cette couche et `server/db.ts`.
- `src/features/<module>/` : écrans par module. `src/ui/` : design system.
- `server/` : API (`app.ts`, `routes/`), authentification et droits (`auth.ts`), référence et historique (`repo.ts`), schéma SQL portable (`schema.sql`), accès base (`db.ts`, seul fichier lié à SQLite), données fictives (`seed.ts`), tests d’API (`api.test.ts`).
- Composants courts, pas de dépendance superflue. Le schéma évolue dans `server/schema.sql` (pas de migrations en dehors de ça tant que tout est local ; `npm run reset` recrée la base).

## Sécurité (non négociable)
- **Chaque route de l’API vérifie la session et le rôle côté serveur** (`requireRole`). Masquer dans l’interface ne suffit jamais.
- Les prix, montants et marges ne sont **jamais renvoyés** aux rôles non autorisés, même en appelant l’API directement : tables séparées (`product_prices`, `quote_line_prices`) et lecture conditionnée au rôle. Tout nouvel endpoint qui touche à l’argent doit avoir un test dans `server/api.test.ts` prouvant qu’un rôle terrain n’en reçoit rien.
- Authentification : mots de passe hachés (bcrypt), session par cookie `httpOnly` + `SameSite=Lax`, contrôle d’origine sur les requêtes qui modifient des données, blocage temporaire après échecs répétés.
- La référence EV-AAAA-NNNN et l’historique (`audit_log`) sont gérés par le serveur dans la même transaction que la modification, jamais par le navigateur.
- Données exclusivement fictives. **Décision de projet : le changement de rôle en un clic et le bloc « Comptes de démonstration » de l’écran de connexion sont des fonctionnalités permanentes**, actives partout et toujours (local comme build de production) : aucune variable d’environnement, aucun « mode démo », aucune condition sur `import.meta.env.DEV`. Le changement de rôle (`POST /api/session/switch`, menu « Changer de rôle » au bas de la barre latérale) ouvre une **vraie** session du compte choisi côté serveur (nouveau cookie) ; il exige une session ouverte et n’accepte que des comptes existants. À remplacer par une vraie gestion des accès si l’application contenait un jour des données réelles.
- Le serveur n’écoute que sur 127.0.0.1.

## Rôles
admin_ceo, commercial, rh_logistique, responsable_cuisine, maitre_hotel, employe_terrain (chauffeur, cuisinier, serveur, flexi_job), facturation. Table `users` (rôle inclus). Navigation et routes du front filtrées par rôle (`src/domain/roles.ts`) ; les règles réelles sont dans l’API.

## Design system
- Tout est en variables CSS dans `src/index.css` (couleurs, polices, rayons, espacements), branchées sur Tailwind : changer la palette = un seul endroit.
- Ivoire `#FAF8F4`, surfaces blanches, texte principal `#332821`, secondaire `#6B6058`, bordures `#E7E2DA`. **Une seule couleur d’accent** : taupe `#7F6351` (survol `#664F41`, fond actif clair `#F2EFEE`), pour le bouton principal, le lien actif et le focus. Filets décoratifs : taupe clair `#C5B9B1` dérivé de l’accent (plus de doré). Statuts sobres, toujours avec un libellé et une icône.
- Contrastes WCAG AA vérifiés (tableau dans `/styleguide`) : à revérifier à chaque changement de couleur.
- Cormorant Garamond (titres, 500-600), Jost (interface, 400 ; 300 seulement au-delà de 20 px). Corps 16 px, 17 px sur mobile.
- Coins 8 px, ombres très légères, pas de dégradés, pas d’émojis, icônes lucide-react avec libellé.

## Utilisabilité
Mise en page commune (`src/features/layout/AppShell.tsx`) : barre latérale desktop **fixe et pleine hauteur d’écran** (`sticky` + `h-dvh`), seule la liste des modules défile ; le bas (« Changer de rôle », « Se déconnecter ») est toujours visible. Menu mobile contenu dans l’écran, mêmes deux contrôles en bas. Ne jamais remettre une barre étirée sur la hauteur de la page. Garde-fou : `e2e/03-layout.spec.ts`.

Zones cliquables ≥ 44 px (56 px pour l’action principale sur mobile). Un seul bouton principal par écran, libellés explicites (« Enregistrer le brouillon »). Vocabulaire métier, erreurs qui disent quoi faire. Toast après chaque enregistrement, confirmation avant toute action irréversible. Contraste WCAG AA, clavier, focus visible.

## Formats
Interface en français. Dates JJ/MM/AAAA, heures 24 h, euros avec virgule, fuseau Europe/Brussels (`src/domain/format.ts`).

## Git
Un commit par étape logique, messages en français.
