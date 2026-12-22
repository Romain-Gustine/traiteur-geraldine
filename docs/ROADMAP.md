# Feuille de route

Règle : **une user story par session** (exception demandée : les phases 3 à 12 ont été réalisées en une seule session, story par story, chacune testée et commitée). Application **100 % locale** : aucun déploiement, aucun compte externe. À la fin de chaque phase, on s’arrête, on liste les tests manuels, et on valide avant la suivante.

| Phase | Contenu | État |
|---|---|---|
| 0 | Socle, design system, connexion, seed, documentation | Fait |
| 1 | US12 Centraliser une demande client | Fait |
| 2 | US4B Contrôler le prix et la marge | Fait |
| 3 | US4A Contrôler la faisabilité avant de valider un devis | Fait |
| 4 | US7 Affecter le personnel et les véhicules | Fait |
| 5 | US5 Consulter mon planning du jour | Fait |
| 6 | US1 Consulter la fiche événement simplifiée | Fait |
| 7 | US6 Modifier une commande à la dernière minute | Fait |
| 8 | US10 Suivre l’état des événements de la semaine | Fait |
| 9 | US8 Préparer la facturation | Fait |
| 10 | US3 Encoder une absence | Fait |
| 11 | US2 Rédiger un rapport d’événement | Fait |
| 12 | US9 Calculer les achats et les préparations | Fait |
| V2 | Lisibilité, simplification des écrans, paramètres, tutoriel, retours du 6 novembre et du 4 décembre | Fait sur la branche `v2`, à valider |

> Dépendances du backlog : US4A et US7 s’appuient sur US3 (absences). La table `absences` est créée dès la Phase 3 (US4A) avec des absences validées fictives dans le seed : les contrôles de disponibilité (Phases 3 et 4) fonctionnent donc dès maintenant. La Phase 10 (US3) n’ajoute que l’écran de saisie de l’employé et la validation par les RH.

## Décisions prises à la fin de la Phase 1 (à confirmer avec le client quand c’est indiqué)
- **Réinitialisation de mot de passe** : hors périmètre ; **limite du prototype** (un administrateur devrait recréer le compte).
- **Dossiers** : tous les commerciaux voient et modifient tous les dossiers.
- **Statut « Demande »** : conservé, **à confirmer avec le client** (le backlog ne liste que Devis, Commandé, En cours, Clôturé).
- **Horaires** : facultatifs pour passer au devis, **obligatoires pour passer à « Commandé »** (contrôle de la validation, Phase 2).
- **Prix minimum** : défini **par produit** (**confirmé**), modifiable par admin_ceo et responsable_cuisine.
- **Validation de la commande** : par commercial et admin_ceo (**confirmé**) ; un devis sans ligne ne peut pas être validé (« Le devis ne contient aucune ligne »).
- **Changement de prix minimum** : réévalue uniquement les dossiers au statut Devis ; les dossiers Commandé et suivants ne sont jamais rebloqués.
- **Dérogation** : admin_ceo peut retirer une dérogation accordée, motif obligatoire, tracé dans l’historique.
- **Rapports (US2)** : visibles par admin_ceo, commercial et rh_logistique (backlog US2-2).

## Phase 2 — US4B Contrôler le prix et la marge (faite)
- **Dépend de** : US12. **Table ajoutée** : `price_overrides` (dérogations tracées). **Routes** : `/api/pricing` (admin_ceo et responsable_cuisine : prix de vente et minimum, historique), `/api/events/:id/checks` et `/api/events/:id/validate`, `/api/events/lines/:id/override-request` (demande) et `/override` et `/override-revoke` (retrait, motif obligatoire) (admin_ceo seul).
- **Action unique « Valider la commande » (Devis → Commandé)** : liste de contrôles dans `src/domain/orderValidation.ts` (`ORDER_CHECKS`), exécutée côté serveur. Chaque contrôle renvoie OK ou un motif bloquant en français. US4B y met trois contrôles (devis non vide, horaires, prix minimum) ; **US4A ajoutera la faisabilité en ajoutant un élément à la liste**, sans réécrire la route. Tant que US4A n’existe pas, une validation réussie passe directement à « Commandé ».
- **Critères d’acceptation** :
  - US4B-1 : écran « Catalogue et prix » (prix de vente et minimum par produit, historique dans `audit_log`) ; un minimum supérieur au prix de vente est refusé.
  - US4B-2 : toute ligne sous le minimum est signalée dans le devis (badge + « Prix inférieur au minimum de X € ») et bloque la validation, avec la liste des lignes.
  - US4B-3 : seul admin_ceo accorde une dérogation, ligne par ligne, avec un motif obligatoire ; tracée (qui, quand, motif, prix accordé, minimum du moment). Elle tombe si le prix de la ligne change. Le commercial peut « Demander une dérogation » (ligne marquée en attente, visible de l’admin).
- **Règles retenues** : la dérogation porte sur **un prix précis** ; une modification de la seule quantité ne la fait pas tomber ; si la cuisine relève ensuite le prix minimum, les lignes des dossiers **au statut Devis** sont réévaluées aussitôt, celles des dossiers Commandé et suivants ne sont plus signalées ni bloquées.
- **Reste à clarifier avec le client** : niveau du prix minimum au-delà du produit (formule, menu) ; faut-il permettre de changer le prix minimum d’un devis déjà commandé (non prévu).

## Phase 3 — US4A Contrôler la faisabilité avant de valider un devis
- **Dépend de** : US12 (et US3, voir note). **Tables à ajouter** : **`absences`** (créée dès cette phase), `feasibility_overrides`, `ingredients` / `stock_levels` (articles critiques, version minimale), éventuellement `vehicles`.
- **Seed** : ajouter des **absences validées fictives** (statut « validée ») pour que le contrôle de disponibilité du personnel soit démontrable sans l'écran US3. US3 ajoutera plus tard l'écran de saisie et la validation par les RH.
- **Critères** :
  - À la validation, vérifier la disponibilité du personnel à la date (absences validées comprises) et le stock des articles critiques.
  - Si une ressource manque, laisser le statut « Devis » et afficher un message qui explique pourquoi.
  - Permettre au CEO de forcer le passage en justifiant sa décision, qui est tracée.
  - Si tout est disponible, passer automatiquement le statut à « Commandé ».
- **À clarifier** : qui peut forcer la validation, et quelles ressources sont « critiques » ?

## Phase 4 — US7 Affecter le personnel et les véhicules une seule fois
- **Dépend de** : US12, US3. **Tables à ajouter** : `vehicles`, `assignments` (`absences` existe déjà depuis la Phase 3).
- **Critères** :
  - L’affectation apparaît sur la fiche événement et dans le planning de la personne (US1, US5).
  - Signaler un conflit si la personne ou le véhicule est déjà affecté, ou si la personne est absente.
  - Afficher les absences validées pendant l’affectation.
  - Prévoir les flexi-jobs parmi les personnes affectables.

## Phase 5 — US5 Consulter mon planning du jour
- **Dépend de** : US7. **Tables** : aucune nouvelle (lecture de `assignments` et `events`, sans prix).
- **Critères** :
  - N’afficher que les affectations de la personne connectée.
  - Limiter le texte, de grandes zones cliquables.
  - Vue imprimable en un clic.
  - Aucune donnée financière.

## Phase 6 — US1 Consulter la fiche événement simplifiée
- **Dépend de** : US7. **Tables** : aucune nouvelle ; route API de lecture de `events` / `quote_lines` (sans aucun prix) pour le maître d’hôtel.
- **Critères** :
  - Date, lieu, horaires, menu résumé, nombre de personnes et personnel affecté.
  - Accessible en 2 clics maximum depuis l’accueil, y compris sur mobile.
  - Lecture seule des informations des autres pôles.
  - Jamais de donnée financière.

## Phase 7 — US6 Modifier une commande à la dernière minute
- **Dépend de** : US12, US4A. **Tables à ajouter** : `change_notifications`, paramètre de date limite de modification.
- **Critères** :
  - Modifier quantité, menu ou horaire sur la fiche d’un événement « Commandé » sans ressaisie.
  - Alerter cuisine, logistique et RH concernés avec l’ancienne et la nouvelle valeur.
  - Historique de qui a modifié quoi et quand (déjà alimenté par `audit_log`).
  - Signaler un dépassement de ressources avec un message explicatif.
  - Accord d’un responsable au-delà de la date limite.
  - L’horaire n’existe qu’à un seul endroit.
- **À clarifier** : date limite actuelle et exceptions.

## Phase 8 — US10 Suivre l’état des événements de la semaine
- **Dépend de** : US4A, US7. **Tables** : aucune nouvelle (calculs sur `events`, `assignments`, stock).
- **Critères** :
  - Date, lieu et statut de chaque événement.
  - Indicateur vert/orange/rouge pour personnel, véhicules et stock, avec la raison de tout orange ou rouge.
  - Fiche complète en 1 clic.
  - Règle explicite par indicateur (ex. personnel vert si complet, orange si incomplet à J-3, rouge à J-1).
- **À clarifier** : seuils de couleur.

## Phase 9 — US8 Préparer la facturation en fin d’événement
- **Dépend de** : US6, US2. **Tables à ajouter** : `invoices`, `invoice_lines`. API : lecture des prix pour `facturation`.
- **Critères** :
  - Tout événement « Clôturé » apparaît dans « à facturer ».
  - Quantités et prix finaux repris sans ressaisie.
  - Consulter le rapport d’événement (US2) avant d’émettre la facture.
  - Export compatible Winbooks (fichier fictif).
  - Accès aux montants réservé aux personnes habilitées.
- **À clarifier** : Winbooks reste-t-il l’outil, et sous quel format ?

## Phase 10 — US3 Encoder une absence (Should)
- **Tables à ajouter** : aucune (`absences` existe depuis la Phase 3) ; ajout de l'écran de saisie et de la validation par les RH.
- **Critères** :
  - Créer une demande avec date de début et de fin.
  - Visible par les RH, qui valident ou refusent ; seules les absences validées bloquent les affectations.
  - Même mécanisme pour les disponibilités des flexi-jobs.
  - Aucun accès aux données commerciales ou financières.
- **À clarifier** : qui encode réellement aujourd’hui ?

## Phase 11 — US2 Rédiger un rapport d’événement (Should)
- **Dépend de** : US1. **Tables à ajouter** : `event_reports`.
- **Critères** :
  - Création uniquement si l’événement est « En cours » ou « Clôturé ».
  - Rapport lié à l’événement, visible du commercial et des RH.
  - Brouillon possible, à envoyer plus tard.

## Phase 12 — US9 Calculer les achats et les préparations (Should)
- **Dépend de** : US6. **Tables à ajouter** : `ingredients`, `recipe_ingredients`, `stock_levels`, `purchase_orders`, `purchase_order_lines`.
- **Critères** :
  - Calcul des préparations et achats depuis les événements « Commandé », le nombre de personnes et les fiches recettes.
  - Signaler toute recette incomplète au lieu d’un calcul partiel.
  - Déduire le stock et signaler les produits sous le stock minimum.
  - Transformer la liste en bon de commande fournisseur sans ressaisie.
  - Recalculer après modification (US6) et afficher la différence.
- **Prototype** : limité à 15-20 produits fictifs.

## V2 — Retours de la réunion du 6 novembre (terminée, en mode démo)

1. Cuisiniers à la cuisine centrale, jamais sur un événement ; rôle « responsable événementiel ».
2. Retours du CEO : congés bloquants, heures de l’équipe, règle des 24 h, dérogations, factures automatiques, rapports avec photos et incidents, tournée du chauffeur, relances, origine des clients, archives, contrôles au départ, matériel.
3. Charte graphique Traiteur Géraldine.
4. Écrans allégés : une question par écran, le détail à la demande.
5. Couleurs pour daltoniens, taille du texte, tutoriel selon le rôle.

Règles retenues et questions ouvertes : `docs/hypotheses.md`, partie V2. **Changement de schéma** : une base locale plus ancienne doit être recréée (`npm run reset`, après avoir arrêté `npm run dev`). En ligne, la base est recréée à chaque démarrage.
