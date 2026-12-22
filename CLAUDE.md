# Traiteur Géraldine — prototype

Prototype d’application web pour Traiteur Géraldine, entreprise familiale belge de traiteur et d’organisation d’événements (buffets, mariages, événements d’entreprise, livraison ; 2 à 1000 couverts, jusqu’à 7 événements par week-end). Projet de Master Business Analyst : le code doit rester **lisible et explicable**, et chaque règle métier **traçable vers une user story**.

Sources : `docs/User stories (1).docx` (backlog), `docs/ROADMAP.md` (phases), `docs/data-model.md` (modèle de données), `docs/hypotheses.md` (règles choisies, dont les retours du 6 novembre ; ceux datés du 4 décembre sont abandonnés).

## Règles de travail
- **Déploiement : Render, à partir de GitHub.** Un seul service Express sert l’API et le front ; tout envoi sur `main` met le site en ligne. Travailler sur une branche (V2 : `v2`) et **ne rien pousser sur `main` sans l’accord de l’utilisateur**. Ne pas toucher à `netlify.toml`.
- **Environnement de l’utilisateur** : `npm run dev` tourne en permanence (ports 5173 et 3001, base `data/traiteur.db`). Pour tes tests, utilise une **instance séparée sur d’autres ports avec une base temporaire** ; ne fais **jamais** `npm run reset` sur sa base ; **préviens-le en fin de phase** si un changement de schéma impose un reset.
- **Avancer par phases, sans s’arrêter entre elles** (décision de la V2, qui remplace « une user story par session »). À la fin, fournir : résumé, comptes de démo, scénario de test manuel, ce qui reste à faire.
- Tester soi-même avant de rendre la main : lancer l’application, passer par l’API réelle, lancer Vitest.

## Stack
Front : Vite + React + TypeScript + Tailwind CSS (v4) + React Router. Back : serveur Node (Express) dans `server/` + base **SQLite** locale (`better-sqlite3`, fichier `data/traiteur.db` ignoré par git). Tests : Vitest.

Commandes : `npm run dev` (API + front, crée et remplit la base au premier lancement), `npm run reset` (repart de zéro ; arrêter `npm run dev` avant), `npm test`, `npm run build`, `npm run test:e2e` (`E2E_SHIFT=10` décale les ports pour lancer deux séries en parallèle).
Adresses : front http://localhost:5173, API http://127.0.0.1:3001 (le front relaie `/api` via Vite).

## Architecture
- `src/domain/` : règles métier **pures** (sans React ni accès base/réseau), testées. Chaque fonction cite sa US en commentaire (`// US12-2`). Statuts isolés dans `statuses.ts`. Ces règles sont aussi importées par le serveur (une seule source de vérité).
- `src/data/` : seule couche qui appelle l’API (`http.ts` + un fichier par entité). Pour changer de serveur ou de base, on ne touche que cette couche et `server/db.ts`.
- `src/features/<module>/` : écrans par module. `src/ui/` : design system.
- `server/` : API (`app.ts`, `routes/`), authentification et droits (`auth.ts`), référence et historique (`repo.ts`), schéma SQL portable (`schema.sql`), accès base (`db.ts`, seul fichier lié à SQLite), données fictives (`seed.ts`), tests d’API (`api.test.ts`).
- Composants courts, pas de dépendance superflue. Le schéma évolue dans `server/schema.sql` (pas de migrations en dehors de ça tant que tout est local ; `npm run reset` recrée la base).

## Sécurité (non négociable)
- **Chaque route de l’API vérifie la session et le rôle côté serveur** (`requireRole`). Masquer dans l’interface ne suffit jamais.
- Les prix, montants et marges ne sont **jamais renvoyés** aux rôles non autorisés, même en appelant l’API directement : tables séparées (`product_prices`, `quote_line_prices`) et lecture conditionnée au rôle. Tout nouvel endpoint qui touche à l’argent doit avoir un test dans `server/api.test.ts` prouvant qu’un rôle terrain n’en reçoit rien. Le chiffre d’affaires et les réglages sont réservés à `admin_ceo` ; le responsable événementiel suit les événements **sans aucun montant**.
- Authentification : mots de passe hachés (bcrypt), session par cookie `httpOnly` + `SameSite=Lax`, contrôle d’origine sur les requêtes qui modifient des données, blocage temporaire après échecs répétés.
- **Un cuisinier ne se rattache jamais à un événement** (ni besoin, ni affectation, ni fiche, ni notification avec un lieu) : il travaille à la cuisine centrale, par jour (`work_shifts`, `src/domain/kitchen.ts`).
- Un congé validé bloque une affectation sans forçage possible. Le commercial n’a aucun accès aux rapports (`reportAccess`).
- La référence EV-AAAA-NNNN et l’historique (`audit_log`) sont gérés par le serveur dans la même transaction que la modification, jamais par le navigateur.
- Données exclusivement fictives. **Décision de projet : le changement de rôle en un clic et le bloc « Comptes de démonstration » de l’écran de connexion sont des fonctionnalités permanentes**, actives partout et toujours (local comme build de production) : aucune variable d’environnement, aucun « mode démo », aucune condition sur `import.meta.env.DEV`. Le changement de rôle (`POST /api/session/switch`, menu « Changer de rôle » au bas de la barre latérale) ouvre une **vraie** session du compte choisi côté serveur (nouveau cookie) ; il exige une session ouverte et n’accepte que des comptes existants. À remplacer par une vraie gestion des accès si l’application contenait un jour des données réelles.
- En local, le serveur n’écoute que sur 127.0.0.1.

## Rôles
admin_ceo, commercial, rh_logistique, responsable_cuisine, maitre_hotel, employe_terrain (chauffeur, cuisinier, serveur, flexi_job), facturation, responsable_evenementiel (V2 : contact client pendant l’événement, reçoit les rapports). Table `users` (rôle inclus). Navigation et routes du front filtrées par rôle (`src/domain/roles.ts`) ; les règles réelles sont dans l’API.

## Design system
- Tout est en variables CSS dans `src/index.css` (couleurs, polices, rayons, espacements), branchées sur Tailwind : changer la palette = un seul endroit.
- Charte Traiteur Géraldine : fond crème `#FAF8F4`, cartes blanches, texte `#332821` ou `#4A413A`, brun `#7F6351` (seule couleur d’accent), menu `#262321`. Orange `#F9B000` et vert `#BABA0F` : **décor de marque uniquement**, jamais du texte ni un statut. Bordures à 3:1 au moins pour les champs et boutons. En cas de conflit, la lisibilité passe avant la charte.
- Statuts : toujours **couleur + icône de forme différente + libellé** (`Badge`, `Alert`, `TONES`). Le mode daltonien (`[data-colors='daltonien']`, base Okabe-Ito) ne change que des variables CSS : ne jamais écrire une couleur de statut en dur.
- Contrastes WCAG AA vérifiés dans les deux modes par `server/contrast.test.ts` et visibles dans `/styleguide` (hors du menu).
- Corps 17 px sur ordinateur, 18 px sur mobile, **rien sous 15 px**. Titres de page et de carte : `--f-display` (Cormorant Garamond 700 en attendant un kit Adobe Fonts pour Corsario : une seule variable à changer). Tout le reste : DM Sans. Les polices sont hébergées avec l’application (`@fontsource`).
- Boutons en pilule, cartes 24 px, champs 12 px. La pastille brune à flèche (`GoChip`) est réservée à la navigation. Pas de dégradés, pas d’émojis, icônes lucide-react avec libellé.

## Utilisabilité
**Chaque écran répond à une question en un coup d’œil ; le détail vient à la demande** (onglets, `Disclosure`, `usePaged` : 15 éléments, 6 pour les dossiers). Un écran principal ne dépasse pas deux hauteurs d’écran à l’ouverture sur ordinateur (vérifié par `e2e/01-captures.spec.ts`).

Tutoriel : textes dans `src/features/tutorial/texts.ts`. Préférences (couleurs, taille du texte, tutoriel vu) dans `localStorage`, jamais sur le serveur.

Mise en page commune (`src/features/layout/AppShell.tsx`) : barre latérale desktop **fixe et pleine hauteur d’écran** (`sticky` + `h-dvh`), toutes les entrées du menu sont visibles sans défiler dès 720 px de haut ; le bas (« Changer de rôle », « Se déconnecter ») est toujours visible. Menu mobile contenu dans l’écran, mêmes deux contrôles en bas. Ne jamais remettre une barre étirée sur la hauteur de la page. Garde-fou : `e2e/03-layout.spec.ts`.

Zones cliquables ≥ 44 px (56 px pour l’action principale sur mobile). Un seul bouton principal par écran, libellés explicites (« Enregistrer le brouillon »). Vocabulaire métier, erreurs qui disent quoi faire. Toast après chaque enregistrement, confirmation avant toute action irréversible. Contraste WCAG AA, clavier, focus visible.

## Formats
Interface en français. Dates JJ/MM/AAAA, heures 24 h, euros avec virgule, fuseau Europe/Brussels (`src/domain/format.ts`).

## Git
Un commit par étape logique, messages en français.
