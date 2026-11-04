# Prompt Claude Code — Phase 0 (socle + connexion) et Phase 1 (US12)

## Avant de lancer
1. Crée un dossier vide, par ex. `traiteur-geraldine-app/`, et un sous-dossier `docs/`.
2. Copie `User_stories_1.docx` dans `docs/`.
3. Crée un projet gratuit sur supabase.com (région Europe). Garde sous la main : Project URL, anon key, service_role key.
4. Ouvre Claude Code dans le dossier, passe en mode plan (Shift+Tab) et colle le prompt ci-dessous. Valide le plan avant qu'il code.

---

## Prompt à coller

```
Tu es le développeur principal d'un prototype d'application web pour Traiteur Géraldine, entreprise familiale belge de traiteur et d'organisation d'événements (buffets chauds et froids, mariages, événements d'entreprise, réceptions sur mesure, livraison ; de 2 à 1000 couverts, jusqu'à 7 événements par week-end). Projet de Master Business Analyst : le code doit rester lisible et explicable, chaque règle métier doit être traçable vers une user story.

Le backlog complet est dans docs/User_stories_1.docx. Lis-le en entier avant de planifier.

## Périmètre de CETTE session
Uniquement la Phase 0 (socle + écran de connexion) et la Phase 1 (US12). Ne code rien des autres user stories. À la fin, arrête-toi et donne-moi une checklist de test manuel. Je vérifierai avant d'envoyer la phase suivante.

## Contraintes techniques (non négociables)
- Application navigateur uniquement, responsive (PC bureau + smartphone terrain). Pas d'app native, pas de PWA pour l'instant.
- Doit tourner en localhost (npm run dev) et sera déployée plus tard sur Netlify. Prévois dès maintenant un netlify.toml avec la redirection SPA.
- Stack : Vite + React + TypeScript + Tailwind CSS + React Router. Base de données et authentification : Supabase (PostgreSQL + Supabase Auth). Tests : Vitest pour les règles métier.
- Schéma de base de données en migrations SQL versionnées dans supabase/migrations/, appliquables via la CLI Supabase (supabase db push) ou en copiant dans l'éditeur SQL. Explique-moi les deux options.
- Sécurité : Row Level Security activée sur toutes les tables. Les données financières (prix, montants, marges) ne doivent jamais être lisibles par les rôles terrain, y compris via l'API : sépare-les dans une table ou une vue dédiée protégée par RLS, pas seulement cachées dans l'interface.
- Secrets : .env.local (ignoré par git) + .env.example. La service_role key ne sert qu'au script de seed côté Node, jamais dans le code client (pas de préfixe VITE_). Je te fournirai les clés quand tu me les demanderas.
- Données exclusivement fictives (noms, clients, téléphones, adresses). Aucune donnée réelle de l'entreprise.
- Interface, messages et données en français. Format belge : dates JJ/MM/AAAA, heures 24 h, euros avec virgule, fuseau Europe/Brussels.
- Git initialisé, un commit par étape logique, messages en français.

## Architecture du code
- src/domain/ : règles métier pures (statuts, champs obligatoires, génération de référence…), sans React ni Supabase, testées avec Vitest. Chaque fonction référence sa US en commentaire (ex. // US12-2).
- src/data/ : accès Supabase, un fichier par entité.
- src/features/<module>/ : écrans par module fonctionnel.
- src/ui/ : composants du design system (Button, Input, Select, Card, Badge de statut, Table, EmptyState, Toast, Modal de confirmation).
- Garde les composants courts. Pas de dépendance superflue.

## Rôles (prépare-les tous maintenant, même si seuls certains servent en Phase 1)
admin_ceo, commercial, rh_logistique, responsable_cuisine, maitre_hotel, employe_terrain (sous-type : chauffeur, cuisinier, serveur, flexi-job), facturation.
Une table profiles liée à auth.users porte le rôle. La navigation n'affiche que les modules autorisés pour le rôle connecté. Chaque rôle arrive sur sa propre page d'accueil (pour l'instant un écran d'accueil simple « Bonjour <Prénom> » avec les raccourcis disponibles ; les autres modules apparaissent en « Bientôt disponible » uniquement pour admin_ceo).

## Direction artistique
Référence : https://www.traiteurgeraldine.be/ (+ Facebook, Instagram). Récupère le site et les logos (Logo_traiteur, Logo_cuisine dans /sites/default/files/2024-08/) et extrais-en la couleur d'accent principale. Montre-moi les valeurs hex trouvées avant de les appliquer. Si tu n'y arrives pas, utilise la palette de repli ci-dessous et dis-le-moi.
Objectif : plus haut de gamme que le site, sobre et épuré. Un outil de travail quotidien, pas une vitrine.
- Fond ivoire chaud (#FAF8F4), surfaces blanches, texte anthracite (#2B2A28), texte secondaire gris chaud (#6F6A63), bordures fines (#E7E2DA).
- Une seule couleur d'accent (celle du logo), utilisée avec parcimonie : bouton principal, lien actif, focus. Repli : vert sauge profond #4F5D4A. Plus une teinte dorée discrète (#B8975A) réservée aux filets et détails, jamais pour du texte courant.
- Couleurs de statut sobres et désaturées (vert, orange, rouge) toujours accompagnées d'un libellé texte, jamais la couleur seule.
- Typographies : Cormorant Garamond (titres, graisse 500-600) et Jost (texte et interface, 400 ; 300 uniquement au-delà de 20 px). Corps de texte 16 px minimum, 17 px sur mobile.
- Toutes les couleurs, polices, rayons et espacements en variables (CSS custom properties branchées sur Tailwind), pour pouvoir changer la palette à un seul endroit.
- Beaucoup d'espace blanc, coins légèrement arrondis (8 px), ombres très légères, pas de dégradés, pas d'émojis. Icônes fines (lucide-react), toujours accompagnées d'un libellé.

## Utilisabilité (le public inclut des personnes peu à l'aise avec l'informatique)
- Zones cliquables de 44 px minimum, 56 px pour les actions principales sur mobile.
- Un seul bouton principal par écran. Libellés d'action explicites (« Enregistrer le brouillon », pas « OK »).
- Vocabulaire métier, aucun jargon technique. Messages d'erreur qui expliquent quoi faire.
- Confirmation visible après chaque enregistrement (toast). Confirmation avant toute action irréversible.
- Contraste WCAG AA minimum, navigation clavier, focus visible.
- Desktop : barre latérale. Mobile : en-tête simple + menu.

## PHASE 0 — Socle et connexion
1. Initialise le projet, le design system (src/ui/) et une page /styleguide (accessible à admin_ceo uniquement) qui montre couleurs, typographies et composants.
2. Écran de connexion : logo ou nom « Traiteur Géraldine » en Cormorant, champ e-mail, champ mot de passe avec bouton afficher/masquer, bouton « Se connecter », message d'erreur clair, état de chargement. Pas d'inscription publique : les comptes sont créés par l'administrateur.
3. En mode développement uniquement (import.meta.env.DEV), un bloc discret « Comptes de démonstration » sous le formulaire permet de se connecter en un clic avec un compte de chaque rôle. Ce bloc ne doit jamais apparaître en production.
4. Déconnexion, routes protégées par rôle, redirection vers l'accueil du rôle après connexion.
5. Script npm run seed (Node, service_role) qui crée : un compte par rôle (plusieurs employés terrain dont un flexi-job), une quinzaine de clients fictifs, 15 à 20 produits fictifs de traiteur (avec catégorie, unité, prix de vente et prix minimum), et 6 à 8 dossiers d'événements répartis sur les deux prochaines semaines à différents statuts. Le seed doit pouvoir être relancé sans créer de doublons.
6. Crée docs/data-model.md : le modèle de données cible pour TOUTES les Must (US12, US4A, US4B, US6, US7, US5, US1, US10, US8) et les Should (US2, US3, US9), avec un diagramme Mermaid ER. Ne crée en base que les tables nécessaires aux Phases 0 et 1, mais conçois-les pour ne pas devoir les casser ensuite (prix et quantités de lignes, historique de modifications, horaires stockés à un seul endroit — exigence US6-6).
7. Crée docs/ROADMAP.md avec les phases suivantes, une US par phase, dans cet ordre : 2 US4B, 3 US4A, 4 US7, 5 US5, 6 US1, 7 US6, 8 US10, 9 US8, 10 US3, 11 US2, 12 US9. Pour chaque phase : dépendances, tables à ajouter, critères d'acceptation repris du backlog.
8. Crée CLAUDE.md à la racine : contexte du projet, stack, conventions, règles de sécurité, design system, et la règle « une US par session, s'arrêter et lister les tests manuels ». Pour que les prochaines sessions repartent de là.
9. README.md : installation pas à pas pour un débutant (Node, clés Supabase, migrations, seed, lancement), et comptes de démo.

## PHASE 1 — US12 : Centraliser une demande client (acteur : commercial)
Lis la US12 dans le backlog. Exigences :
- US12-1 : saisir contact (nom, prénom, société facultative, téléphone, e-mail), date souhaitée, lieu (adresse), nombre estimé de personnes, type de prestation (buffet froid, buffet chaud, mariage, événement d'entreprise, réception sur mesure, livraison), remarques libres. Un client existant peut être retrouvé et réutilisé au lieu d'être retapé.
- US12-2 : enregistrer un brouillon incomplet. Les champs manquants sont signalés clairement (liste en tête de fiche + marquage des champs) et bloquent uniquement le passage à l'étape devis, pas l'enregistrement.
- US12-3 : bouton « Préparer le devis » : passe le dossier au statut Devis si les champs obligatoires sont complets. Le devis fait partie du même dossier : il reprend automatiquement client, date, lieu, nombre de personnes et type, sans ressaisie. Le commercial y ajoute des lignes (produit du catalogue, quantité, prix unitaire prérempli, sous-total, total). Le contrôle du prix minimum n'est PAS dans cette phase (ce sera US4B).
- US12-4 : liste des dossiers avec recherche par nom de client, date d'événement ou référence, filtre par statut, tri par date.
- Référence unique générée automatiquement (format EV-AAAA-NNNN).
- Cycle de statuts : Demande → Devis → Commandé → En cours → Clôturé. « Demande » est une hypothèse de notre part pour le brouillon (le backlog liste Devis, Commandé, En cours, Clôturé) : isole les statuts dans src/domain/ pour pouvoir changer facilement. En Phase 1, seuls Demande et Devis sont manipulables.
- Accès : commercial et admin_ceo en création et modification. Les autres rôles n'ont pas accès au module en Phase 1.
- Tests Vitest : champs obligatoires, passage Demande → Devis autorisé ou refusé, génération de référence, calcul des totaux du devis.

## Livraison de fin de session
1. Résumé de ce qui a été construit, fichier par fichier pour les éléments clés.
2. Commandes exactes pour lancer en localhost.
3. Checklist de test manuel (connexion par rôle, création d'un brouillon incomplet, passage au devis, recherche, vérification qu'un employé terrain ne voit ni le module ni aucun prix, y compris en appelant l'API).
4. Liste des hypothèses prises et questions ouvertes pour le client.
Ne commence pas la Phase 2.
```

---

## Prompts des phases suivantes (gabarit)

```
Lis CLAUDE.md et docs/ROADMAP.md. Implémente uniquement la Phase <N> (<USxx>) en respectant le design system et les conventions existantes. Ajoute les migrations nécessaires, mets à jour le seed et docs/data-model.md, écris les tests Vitest des règles métier. Corrections à intégrer d'abord : <tes retours sur la phase précédente>. Termine par la checklist de test manuel et les questions ouvertes, puis arrête-toi.
```
