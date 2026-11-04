# Traiteur Géraldine — prototype

Prototype d’application web pour Traiteur Géraldine, entreprise familiale belge de traiteur et d’organisation d’événements (buffets, mariages, événements d’entreprise, livraison ; 2 à 1000 couverts, jusqu’à 7 événements par week-end). Projet de Master Business Analyst : le code doit rester **lisible et explicable**, et chaque règle métier **traçable vers une user story**.

Sources : `docs/User stories (1).docx` (backlog), `docs/ROADMAP.md` (phases), `docs/data-model.md` (modèle de données et hypothèses).

## Règle de travail
**Une user story par session.** Implémenter uniquement la phase demandée, puis **s’arrêter** et fournir : résumé, commandes de lancement, checklist de test manuel, hypothèses et questions ouvertes. Ne pas commencer la phase suivante.

## Stack
Vite + React + TypeScript + Tailwind CSS (v4) + React Router. Supabase (PostgreSQL + Auth). Tests : Vitest. Déploiement futur : Netlify (`netlify.toml`, redirection SPA). Navigateur uniquement, responsive (PC + smartphone), pas de PWA.

Commandes : `npm run dev`, `npm test`, `npm run build`, `npm run seed`.

## Architecture
- `src/domain/` : règles métier **pures** (sans React ni Supabase), testées. Chaque fonction cite sa US en commentaire (`// US12-2`). Statuts isolés dans `statuses.ts`.
- `src/data/` : accès Supabase, un fichier par entité (snake_case base → camelCase code).
- `src/features/<module>/` : écrans par module.
- `src/ui/` : design system (Button, Input/Select/Textarea, Card, Badge/StatusBadge, Table, EmptyState, Toast, ConfirmModal).
- `supabase/migrations/` : migrations SQL versionnées (jamais modifier une migration déjà appliquée : en ajouter une).
- `scripts/seed.ts` : seed idempotent (service_role, Node uniquement).
- Composants courts, pas de dépendance superflue.

## Sécurité (non négociable)
- RLS activée sur **toutes** les tables.
- Les données financières (prix, montants, marges) ne sont **jamais** lisibles par les rôles terrain, y compris via l’API : elles vivent dans des tables séparées (`product_prices`, `quote_line_prices`, futures tables de facturation) protégées par RLS. Masquer dans l’interface ne suffit pas.
- Secrets : `.env.local` (ignoré par git) + `.env.example`. La clé `service_role` n’est utilisée que par `scripts/seed.ts`, jamais dans le code client (pas de préfixe `VITE_`). Ne jamais demander les clés dans le chat.
- Données exclusivement fictives.
- Le bloc « Comptes de démonstration » n’existe qu’en `import.meta.env.DEV`.
- Référence EV-AAAA-NNNN et historique (`audit_log`) gérés par la base (triggers), pas par le code client.

## Rôles
admin_ceo, commercial, rh_logistique, responsable_cuisine, maitre_hotel, employe_terrain (chauffeur, cuisinier, serveur, flexi_job), facturation. Profil dans `profiles` lié à `auth.users`. Navigation et routes filtrées par rôle (`src/domain/roles.ts`) ; les règles réelles sont dans la RLS.

## Design system
- Tout est en variables CSS dans `src/index.css` (couleurs, polices, rayons, espacements), branchées sur Tailwind : changer la palette = un seul endroit.
- Ivoire `#FAF8F4`, surfaces blanches, texte `#2B2A28`, secondaire `#6F6A63`, bordures `#E7E2DA`. Une seule couleur d’accent (bouton principal, lien actif, focus). Doré `#B8975A` pour filets et détails, jamais du texte. Statuts sobres, toujours avec un libellé et une icône.
- Cormorant Garamond (titres, 500-600), Jost (interface, 400 ; 300 seulement au-delà de 20 px). Corps 16 px, 17 px sur mobile.
- Coins 8 px, ombres très légères, pas de dégradés, pas d’émojis, icônes lucide-react avec libellé.

## Utilisabilité
Zones cliquables ≥ 44 px (56 px pour l’action principale sur mobile). Un seul bouton principal par écran, libellés explicites (« Enregistrer le brouillon »). Vocabulaire métier, erreurs qui disent quoi faire. Toast après chaque enregistrement, confirmation avant toute action irréversible. Contraste WCAG AA, clavier, focus visible.

## Formats
Interface en français. Dates JJ/MM/AAAA, heures 24 h, euros avec virgule, fuseau Europe/Brussels (`src/domain/format.ts`).

## Git
Un commit par étape logique, messages en français.
