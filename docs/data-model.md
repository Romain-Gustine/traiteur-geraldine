# Modèle de données cible

Couvre toutes les Must (US12, US4A, US4B, US6, US7, US5, US1, US10, US8) et les Should (US2, US3, US9).
Base **SQLite locale** (`data/traiteur.db`, ignorée par git) accessible uniquement par l'API Node (`server/`). Schéma dans `server/schema.sql`, volontairement en SQL portable (identifiants texte, dates ISO en texte, montants en centimes entiers) pour pouvoir brancher une base hébergée plus tard : seul `server/db.ts` est à adapter.

**État : toutes les tables ci-dessous existent** dans `server/schema.sql` (les 12 user stories sont construites). Écarts avec le schéma cible d'origine : `change_notifications` est devenue **`notifications`** (générique : modification, affectation, absence, rapport, clôture) ; `stock_levels` n'existe pas (le stock est une colonne de `ingredients` et de `critical_items`) ; ajouts : `event_needs`, `event_item_needs`, `critical_items`, `settings`, `change_requests`, `vat_rates`, `invoice_counters`, `recipes`, `suppliers`, `purchase_snapshots`, `purchase_order_counters` ; `events.onsite_contact` (contact sur place, US1). Voir `docs/hypotheses.md` pour chaque choix.

```mermaid
erDiagram
  users ||--o{ events : "crée"
  clients ||--o{ events : "demande"
  events ||--o{ quote_lines : "contient (un seul devis)"
  products ||--o{ quote_lines : "référencé"
  products ||--|| product_prices : "prix (protégé)"
  quote_lines ||--|| quote_line_prices : "prix (protégé)"
  events ||--o{ audit_log : "historique"
  events ||--o{ price_overrides : "dérogation prix (US4B)"
  events ||--o{ feasibility_overrides : "forçage faisabilité (US4A)"
  events ||--o{ assignments : "affectations (US7)"
  users ||--o{ assignments : "personnel"
  vehicles ||--o{ assignments : "véhicule"
  users ||--o{ absences : "demande (US3)"
  events ||--o{ change_notifications : "alertes (US6)"
  users ||--o{ change_notifications : "destinataire"
  events ||--o| event_reports : "rapport (US2)"
  events ||--o| invoices : "facturation (US8)"
  invoices ||--o{ invoice_lines : "lignes finales"
  products ||--o{ recipe_ingredients : "recette (US9)"
  ingredients ||--o{ recipe_ingredients : "composant"
  ingredients ||--o| stock_levels : "stock (US4A, US9)"
  ingredients ||--o{ purchase_order_lines : "achat"
  purchase_orders ||--o{ purchase_order_lines : "contient"

  users { text id PK text email UK text password_hash "bcrypt" text first_name text last_name text role text field_subtype }
  sessions { text token_hash PK text user_id FK text expires_at }
  clients { uuid id PK text last_name text first_name text company text phone text email }
  products { uuid id PK text name text category text unit bool active }
  product_prices { uuid product_id PK numeric sale_price numeric min_price }
  events { uuid id PK text reference UK "EV-AAAA-NNNN" text status uuid client_id FK date event_date time start_time time end_time text location int guest_count text service_type text notes }
  quote_lines { uuid id PK uuid event_id FK uuid product_id FK text label numeric quantity int position }
  quote_line_prices { uuid quote_line_id PK numeric unit_price }
  audit_log { bigint id PK text table_name uuid record_id uuid event_id text field text old_value text new_value uuid changed_by timestamptz changed_at }
  price_overrides { text id PK text event_id FK text quote_line_id FK text status "demandee, accordee, tombee" int price_cents int min_price_cents text requested_by FK text requested_at text approved_by FK text approved_at text reason }
  feasibility_overrides { uuid id PK uuid event_id FK uuid approved_by FK text blocked_reason text justification timestamptz at }
  vehicles { uuid id PK text name text plate int capacity }
  assignments { uuid id PK uuid event_id FK uuid profile_id FK "nullable" uuid vehicle_id FK "nullable" text role_on_event }
  absences { uuid id PK uuid profile_id FK date start_date date end_date text status "demandée, validée, refusée" uuid decided_by FK }
  change_notifications { uuid id PK uuid event_id FK uuid recipient_id FK text field text old_value text new_value timestamptz read_at }
  event_reports { uuid id PK uuid event_id FK uuid author_id FK text body text status "brouillon, envoyé" }
  invoices { uuid id PK uuid event_id FK text status "à facturer, facturé" timestamptz exported_at }
  invoice_lines { uuid id PK uuid invoice_id FK text label numeric quantity numeric unit_price }
  ingredients { uuid id PK text name text unit numeric min_stock }
  stock_levels { uuid ingredient_id PK numeric available }
  recipe_ingredients { uuid product_id FK uuid ingredient_id FK numeric quantity_per_guest }
  purchase_orders { uuid id PK text supplier text status }
  purchase_order_lines { uuid id PK uuid purchase_order_id FK uuid ingredient_id FK numeric quantity }
```

## Choix de conception qui évitent de casser le modèle plus tard

| Besoin | Choix |
|---|---|
| Prix et quantités de lignes (US12, US4B, US6, US8) | Quantité dans `quote_lines` (lisible par le terrain pour le menu résumé, US1) ; **prix dans `quote_line_prices`**, table séparée, jamais renvoyée aux rôles non autorisés. Idem `product_prices`. |
| Données financières invisibles au terrain, même via l’API (US5, US1, US3) | Séparation en tables (`product_prices`, `quote_line_prices`) **et contrôle côté serveur** : chaque route de l’API vérifie le rôle (`server/auth.ts` : `requireRole`, listes `MANAGERS` et `FINANCE`). Pour le catalogue, le prix n’est même pas lu en base pour un rôle non autorisé. Pas seulement un masquage d’interface. |
| Horaires à un seul endroit (US6-6) | `events.start_time` / `end_time` uniquement. Devis, planning et fiche les lisent ; aucune copie ailleurs. |
| Historique de qui a modifié quoi (US6, US4A, US4B) | `audit_log` alimenté par le serveur (`server/repo.ts`), dans la même transaction que la modification, pour `events`, `quote_lines`, `quote_line_prices` : un enregistrement par champ modifié (ancienne valeur, nouvelle valeur, auteur, date). Route lisible par admin_ceo et commercial seulement. |
| Référence unique (US12) | Attribuée par le serveur dans la transaction de création : `reference_counters` (un compteur par année) + contrainte `UNIQUE`. Le navigateur ne la génère jamais ; une référence envoyée par lui est ignorée. |
| Brouillon incomplet (US12-2) | Colonnes facultatives ; une contrainte `CHECK` empêche tout statut au-delà de « demande » si client, date, lieu, nombre de personnes ou type manquent (US12-3). |
| Statuts (US12, US4A, US10) | Enum `event_status` ; règles de transition dans `src/domain/statuses.ts`. |
| Flexi-jobs (US7, US3) | Profils comme les autres, `field_subtype = 'flexi_job'`. Leurs disponibilités passent par `absences`. |
| Dérogations tracées (US4A, US4B) | Tables `feasibility_overrides` (Phase 3) et `price_overrides` (Phase 2 : qui, quand, motif, prix accordé, minimum au moment de la décision). Une dérogation de prix porte sur **un prix précis** : si le prix de la ligne change, elle passe à « tombee » (`audit_log` en garde la trace) ; il en va de même quand admin_ceo la retire (motif obligatoire, tracé). Un changement de prix minimum ne réévalue que les dossiers au statut Devis. |
| Validation de commande (US4B, US4A) | Liste de contrôles pures `ORDER_CHECKS` (devis non vide, horaires, prix minimum) (`src/domain/orderValidation.ts`) exécutée par le serveur ; chaque contrôle renvoie OK ou un motif bloquant. US4A ajoutera la faisabilité à la même liste. |

## Rôles et accès aux données (état Phases 0-1, appliqués par l’API)

| Table | admin_ceo | commercial | facturation | autres rôles |
|---|---|---|---|---|
| users / sessions | interne (connexion) | interne | interne | interne |
| clients, events, quote_lines | lecture/écriture | lecture/écriture | — | — |
| quote_line_prices (via les routes de lignes de devis) | lecture/écriture | lecture/écriture | — (Phase 9 : lecture) | — |
| product_prices (champ `salePrice` du catalogue) | lecture | lecture | lecture | jamais envoyé |
| product_prices : prix de vente **et minimum** (`/api/pricing`) | lecture/écriture | — | — | responsable_cuisine : lecture/écriture ; autres : jamais envoyé |
| prix minimum d’une ligne de devis (routes de lignes) | lecture | lecture | — | jamais envoyé |
| price_overrides : demande | lecture | demande, lecture | — | — |
| price_overrides : octroi et retrait | octroi / retrait (motif obligatoire) | — | — | — |
| products (sans prix) | lecture | lecture | lecture | lecture |
| audit_log | lecture | lecture | — | — |

## Hypothèses

- **Un seul devis par dossier, sans versions.** Les révisions sont tracées par l’historique (`audit_log`), pas par des copies du devis.
- **Authentification maison** : mots de passe hachés avec bcrypt (bibliothèque `bcryptjs`, algorithme bcrypt en JavaScript pur, sans compilation), session par cookie `httpOnly` ; seul le hachage du jeton est stocké. Blocage d’une minute après 5 échecs pour un même e-mail.
- **Absences (US3)** : table `absences` créée dès la Phase 3 (US4A), avec absences validées fictives dans le seed ; US3 ajoutera la saisie et la validation par les RH.
- **« Demande » est un statut ajouté par nous** pour le brouillon. Le backlog liste Devis, Commandé, En cours, Clôturé.
- **Prix minimum défini au niveau du produit** (décision), modifiable par admin_ceo et responsable_cuisine (`PUT /api/pricing/:productId`, historisé). Niveau formule ou menu : à confirmer avec le client.
- **Décisions de la Phase 2** : prix minimum par produit et validation par commercial et admin_ceo (confirmés) ; devis vide non validable ; réévaluation du minimum limitée aux dossiers en Devis ; retrait d’une dérogation par admin_ceo avec motif.
- **Décisions de fin de Phase 1** : réinitialisation de mot de passe hors périmètre (limite du prototype) ; tous les commerciaux voient et modifient tous les dossiers ; statut « Demande » conservé (à confirmer avec le client) ; horaires facultatifs pour le devis, obligatoires pour « Commandé » ; rapports US2 visibles par admin_ceo, commercial et rh_logistique.
- **Winbooks (US8)** : l’export sera un fichier fictif. À valider avec le client : Winbooks reste-t-il l’outil de comptabilité, et quel format d’import ? Sans réponse, un export CSV générique suffit pour la démonstration.
- **Absences (US3)** : le backlog est contradictoire (les cuisiniers encodent eux-mêmes, mais sont peu à l’aise avec le numérique). Le modèle permet les deux (saisie par l’employé ou par les RH pour lui).
- **Recherche de la liste (US12-4)** : filtrée côté interface, suffisant pour quelques centaines de dossiers. À déplacer côté base si le volume augmente.
- **Accueil par rôle** : une seule route `/accueil` dont les raccourcis dépendent du rôle ; `homePath()` dans `src/domain/roles.ts` permettra de séparer les pages plus tard.

## Rôles et accès aux données (état final, appliqués par l'API)

| Domaine (préfixe API) | Rôles autorisés | Données financières |
|---|---|---|
| Dossiers, devis, besoins, validation, modification (`/api/events`, `/api/changes`) | admin_ceo, commercial (décisions : admin_ceo) | oui (prix du devis) |
| Catalogue et prix (`/api/pricing`) | admin_ceo, responsable_cuisine | oui |
| Affectations, planning de la semaine (`/api/assignments`) | rh_logistique, admin_ceo (forçage : admin_ceo) | non |
| Mon planning (`/api/planning`) | employe_terrain, maitre_hotel (leurs affectations) | non |
| Fiche simplifiée, démarrer, clôturer (`/api/sheets`) | tous les rôles internes (terrain : événements affectés) | **jamais** |
| Tableau de bord (`/api/dashboard`) | admin_ceo | non (aucun montant) |
| Facturation (`/api/invoices`) | facturation, admin_ceo | oui |
| Absences (`/api/absences`) | chacun les siennes ; RH : tout | non |
| Rapports (`/api/reports`) | maitre_hotel affecté (écriture) ; commercial, RH, admin, facturation (lecture des rapports envoyés) | non |
| Achats et préparations (`/api/purchasing`) | responsable_cuisine, admin_ceo | non (aucun prix d'achat) |
| Notifications (`/api/notifications`) | chacun les siennes | jamais |

## Ajouts de la V2

| Table ou champ | Rôle | Qui la lit |
|---|---|---|
| `users.role` | nouveau rôle `responsable_evenementiel` | — |
| `events.status` | nouveau statut `refuse` (devis refusé par le client) | — |
| `events.archived_at` | dossier rangé dans les archives | admin_ceo, commercial |
| `events.departed_at`, `departed_by`, `departure_note` | départ de la cuisine, et liste incomplète éventuelle | rôles qui suivent l’événement |
| `work_shifts` | journée de travail sans événement : cuisine, dépôt ou bureau | RH, admin_ceo ; chacun la sienne |
| `price_overrides.kind`, `request_reason` | raison et motif d’une demande de dérogation | admin_ceo, commercial |
| `quote_tracking`, `follow_ups` | suivi du devis et relances | admin_ceo, commercial |
| `event_incidents`, `report_photos` | incidents et photos ; les fichiers sont à côté de la base (ou dans `UPLOAD_DIR`) | voir « Rapports » ci-dessous |
| `checklist_marks` | contrôles cuisine et matériel au départ | équipes concernées et responsables |
| `invoices.sent_at` | facture transmise au client | facturation, admin_ceo |
| `settings` | trois délais réglés par le CEO | admin_ceo |

**Règles d’accès qui remplacent le tableau précédent** (testées dans `server/v2.test.ts` et `server/api.test.ts`) :
- Rapports : admin_ceo et responsable_evenementiel (tout), maitre_hotel (ses événements), rh_logistique (incidents qui la concernent), facturation (« rapport reçu »). **Le commercial et les autres rôles : rien.**
- Aucune route ne rattache un cuisinier à un événement : `assignments` le refuse, et `/api/kitchen` ne renvoie ni événement, ni lieu, ni prix.
- `responsable_evenementiel` ne reçoit aucun prix ni montant.
- Une absence validée bloque l’affectation sans forçage possible.
