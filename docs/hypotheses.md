# Hypothèses prises et questions pour le client

Quand une règle n'était pas tranchée par le backlog, nous avons pris l'hypothèse la plus raisonnable, notée ici avec la **question à poser au client**. Chaque hypothèse est facile à changer (la règle est isolée dans `src/domain/`).

## US4A — Faisabilité avant validation
| Hypothèse | Question à poser au client |
|---|---|
| Besoins proposés : 1 serveur pour 25 personnes, 1 cuisinier pour 40, 1 chauffeur et 1 véhicule par tranche de 150 (arrondi au supérieur, minimum 1 de chaque). Une livraison seule n'a pas de serveur. Le commercial peut modifier. | Quelles sont les vraies règles d'encadrement ? Varient-elles selon le type de prestation ? |
| Le contrôle porte sur la **journée** (pas sur les créneaux horaires), en cumulant tous les dossiers Commandé ou En cours du même jour. | Un même employé peut-il faire deux événements le même jour (midi puis soir) ? |
| Les flexi-jobs ne comptent en renfort que les jours où ils ont une **disponibilité validée** ; un même flexi-job n'est compté qu'une fois, pour un seul type de poste. | Les flexi-jobs déclarent-ils leurs disponibilités à l'avance, ou sont-ils appelés au cas par cas ? |
| Articles critiques (10 maximum) : chafing dishes, tables, chaises, nappes, verres, saumon fumé, filet de bar, foie gras, champagne, fromages. Le stock est une quantité unique, comparée au cumul du jour. | Quelles ressources sont réellement « critiques » ? Le matériel est-il loué à l'extérieur en cas de manque ? |
| Seul admin_ceo peut forcer la faisabilité, avec justification obligatoire. Le forçage ne lève jamais les prix, les horaires ni le devis vide. | Qui a le droit de forcer, et dans quels cas ? |
| Aperçu : vert = tout disponible avec de la marge ; orange = juste suffisant ou flexi-jobs mobilisés ; rouge = manque. | Quels seuils de marge le CEO juge-t-il pertinents ? |

## US7 — Affectations
| Hypothèse | Question à poser au client |
|---|---|
| Une affectation = une ligne par personne ou par véhicule, stockée une seule fois (table `assignments`). Le maître d'hôtel est affecté comme les autres mais n'entre pas dans le besoin chiffré (serveurs, cuisiniers, chauffeurs, véhicules). | Faut-il un besoin chiffré en maîtres d'hôtel (1 par événement) ? |
| Un flexi-job choisit son poste à l'affectation (serveur, cuisinier ou chauffeur). Un flexi-job sans disponibilité validée pour la date est signalé comme un conflit. | Un flexi-job peut-il tenir n'importe quel poste ? |
| Un conflit (personne ou véhicule déjà affecté sur un créneau qui chevauche, absence validée, flexi non disponible) bloque. Seul admin_ceo peut forcer, avec un motif tracé dans l'historique du dossier. Le RH ne peut pas forcer. | Le RH doit-il pouvoir forcer lui-même ? |
| Un événement sans horaires est considéré comme occupant toute la journée. Une heure de fin avant l'heure de début signifie « après minuit ». | — |
| L'employé affecté ou désaffecté reçoit une notification dans l'application. | — |

## US5 — Mon planning du jour
| Hypothèse | Question à poser au client |
|---|---|
| « Cette semaine » va du lundi au dimanche ; le maître d'hôtel a en plus l'onglet « À venir » (60 jours), qui tient lieu de « Mes événements ». | Combien de jours à l'avance un employé veut-il voir son planning ? |
| Le véhicule n'est montré qu'aux chauffeurs (tous les véhicules de l'événement). | Un véhicule est-il attribué à un chauffeur précis ? |
| Le « nom de l'événement » est composé : type de prestation · entreprise (ou nom) du client. | Quel nom les équipes utilisent-elles pour reconnaître un événement ? |
| L'itinéraire est un lien vers l'application de cartes de l'appareil (aucun service intégré). | — |

## US1 — Fiche événement simplifiée (et démarrer / clôturer)
| Hypothèse | Question à poser au client |
|---|---|
| La fiche n'existe que pour un événement confirmé (Commandé, En cours ou Clôturé). Tous les rôles internes la lisent ; un employé de terrain seulement si son affectation existe. | Le terrain doit-il voir les événements non encore confirmés ? |
| « Contact sur place » = champ saisi sur le dossier (nom et téléphone), distinct du client. « Remarques utiles au terrain » = le champ remarques du dossier. | Qui est le contact sur place le plus souvent ? Faut-il un champ « accès / parking » distinct ? |
| Le menu résumé reprend les lignes du devis (libellé et quantité), sans prix. | — |
| « Démarrer l'événement » : maître d'hôtel affecté ou administrateur, le jour J seulement. « Clôturer » : maître d'hôtel affecté, commercial ou administrateur. À la clôture, la facturation reçoit une notification. | Un événement sur deux jours (mariage, minuit passé) se clôture-t-il le lendemain ? |

## US6 — Modifier une commande à la dernière minute
| Hypothèse | Question à poser au client |
|---|---|
| Date limite de modification directe : **J-7** (tirée du site public, qui annonce des modifications possibles jusqu'à une semaine avant). Elle est stockée dans la table `settings` (`modification_deadline_days`), donc modifiable sans toucher au code. | Quelle est la vraie date limite, et quelles exceptions existent (client fidèle, petite modification) ? |
| Au-delà de J-7, la modification d'un commercial devient une **demande en attente** : l'administrateur l'accepte (elle s'applique) ou la refuse avec un motif. Les modifications de l'administrateur s'appliquent directement, toujours tracées. | Un autre responsable que le CEO peut-il donner l'accord (responsable cuisine, RH) ? |
| Modifiable après commande : nombre de personnes, heure de début et de fin, lieu, quantités, prix et lignes du devis (ajout, retrait). **La date de l'événement ne se modifie pas** ici (c'est un nouveau contrôle de faisabilité complet). | Faut-il pouvoir déplacer la date d'un événement commandé ? |
| Un prix modifié reste soumis au prix minimum. Seul l'administrateur peut passer outre, avec un motif tracé (une dérogation « après validation »). | — |
| Prévenus : responsable cuisine et RH (tous les changements, sans prix) ; employés affectés (horaire et lieu seulement). Les prix ne figurent jamais dans une notification. | Le commercial doit-il aussi être prévenu quand le CEO modifie un de ses dossiers ? |
| Un dépassement de ressources après modification **ne bloque pas** : un message explicatif s'affiche sur la fiche du dossier et le tableau de bord le signale. Les besoins en ressources suivent le nombre de personnes tant que personne ne les a modifiés à la main. | — |
| Un manque de ressources déjà accepté par un forçage ne bloque pas la validation d'un autre dossier du même jour qui n'utilise pas cette ressource. | — |

## US10 — Tableau de bord de la semaine
| Hypothèse | Question à poser au client |
|---|---|
| Personnel et véhicules : **vert** si le besoin est couvert ; **« À compléter »** (neutre) si incomplet à plus de J-3 ; **orange** si incomplet à J-3 ou J-2 ; **rouge** si incomplet à J-1, le jour J ou après. Seuils isolés dans `src/domain/indicators.ts`. | Quels seuils de couleur le CEO juge-t-il pertinents ? Les week-ends doivent-ils avoir des seuils plus larges (J-5) ? |
| « Personnel » = serveurs, cuisiniers et chauffeurs affectés par rapport au besoin ; « Véhicules » = véhicules affectés par rapport au besoin. Le maître d'hôtel n'entre pas dans le calcul. | — |
| Stock : rouge pour un événement si un article critique **dont il a besoin** manque pour la journée (tous les dossiers du jour cumulés), vert sinon. | Le stock doit-il être rouge pour tous les événements du jour dès qu'un article manque ? |
| Un devis affiche « Pas encore commandé » et un événement clôturé « Événement terminé » (indicateurs neutres). Les demandes (statut Demande) n'apparaissent pas. | — |
| KPI : événements de la semaine, couverts totaux, % d'événements Commandé ou En cours entièrement staffés (personnel et véhicules), devis en attente et dossiers à facturer (tous, pas seulement la semaine), dérogations et demandes de modification en attente. | Quels autres indicateurs le CEO attend-il ? |
| Le seed place le week-end chargé (7 événements) au prochain samedi et dimanche, et des événements incomplets à J-1, J-2 et J-3 : les couleurs dépendent du jour où l'on consulte. | — |

## US8 — Facturation
| Hypothèse | Question à poser au client |
|---|---|
| « À facturer » = tous les dossiers Clôturé sans facture, du plus ancien au plus récent. « Facturé » est un indicateur sur le dossier clôturé (le statut reste Clôturé). | — |
| La facture reprend les quantités et prix **finaux** du devis (après les modifications de la story US6). Au moment de « Marquer comme facturé », les lignes sont copiées : elles ne changent plus. | Une facture peut-elle être corrigée ou annulée (note de crédit) ? Le prototype ne le gère pas. |
| Numéro de facture attribué par le serveur : **FA-AAAA-NNNN**, séquence annuelle. | Quel format de numérotation la comptabilité impose-t-elle ? |
| **TVA par catégorie de produit, valeurs par défaut à confirmer** avec le comptable : plats, buffets, entrées, accompagnements, fromages, desserts = **12 %** ; boissons, service et livraison = **21 %**. Un taux de 6 % pour la restauration est annoncé en Belgique : à vérifier. Les taux sont modifiables dans l'écran « À facturer ». | Quels taux de TVA appliquer pour chaque type de prestation (service sur place, livraison, boissons) ? |
| Export **CSV fictif de type Winbooks** : une écriture de vente par facture (journal VEN, client 400000 au débit, ventes 7000xx par taux de TVA et TVA collectée 451000 au crédit). Séparateur « ; », décimale « , », dates JJ/MM/AAAA, encodage UTF-8 avec BOM. Ce n'est PAS un format d'import Winbooks réel. | **Winbooks reste-t-il l'outil comptable, et quel format d'import utilise-t-il ?** (Si l'entreprise change d'outil, seul `toWinbooksCsv` dans `src/domain/invoice.ts` est à remplacer.) |
| Le rapport d'événement (US2) est consultable depuis la facture avant l'émission ; son absence n'empêche pas de facturer (un avertissement s'affiche). | La facturation doit-elle attendre le rapport du maître d'hôtel ? |
| Accès aux montants réservé à `facturation` et `admin_ceo` (les routes renvoient 403 aux autres rôles). Le commercial voit les prix du devis, mais pas les factures. | — |

## US3 — Encoder une absence
| Hypothèse | Question à poser au client |
|---|---|
| **Réponse à la contradiction du backlog** (les cuisiniers encodent eux-mêmes, mais sont peu à l'aise avec le numérique) : le modèle permet les **deux**. Chaque employé a « Mes absences » ; `rh_logistique` (et `admin_ceo`) peut aussi encoder une absence **pour le compte d'un employé**, validée tout de suite, et l'employé en est prévenu. | Qui encode réellement aujourd'hui : l'employé ou les RH ? |
| Types : congé, indisponibilité, autre. Statuts : demandée, validée, refusée, annulée. L'employé annule sa demande tant qu'elle n'est pas validée. | Faut-il d'autres types (maladie, formation) ou un justificatif ? |
| **Seules les absences validées** bloquent la faisabilité (US4A) et les affectations (US7). Valider une absence par-dessus une affectation existante n'annule pas l'affectation : les RH sont avertis pour la retirer ou remplacer la personne. | — |
| **Flexi-jobs** : même mécanisme, mais ils déclarent des **disponibilités** ; un flexi-job n'est compté en renfort et affectable sans conflit que les jours couverts par une disponibilité validée. | Un flexi-job est-il disponible par défaut, ou seulement quand il l'a déclaré ? |
| Deux demandes du même type ne peuvent pas se chevaucher pour une même personne (la deuxième est refusée avec un message). | — |
| Le module ne contient aucune donnée commerciale ni financière (vérifié par test). Tous les rôles ont « Mes absences ». | — |

## US2 — Rapport d'événement
| Hypothèse | Question à poser au client |
|---|---|
| Le maître d'hôtel **affecté** est seul à rédiger le rapport, et seulement quand le dossier est **En cours ou Clôturé**. Champs : déroulement, incidents, remarques du client, écarts constatés (quantités, horaires). Un seul rapport par événement. | Y a-t-il des champs en plus (météo, effectif réel, photos) ? |
| Brouillon enregistrable, puis « Envoyer le rapport ». **Un rapport envoyé ne se modifie plus** (le déroulement est obligatoire pour l'envoyer). | Faut-il pouvoir corriger un rapport envoyé (avec historique) ? |
| Une fois envoyé : lisible par commercial, rh_logistique, admin_ceo et facturation (**facturation ajoutée** aux rôles prévus par le backlog, pour la consulter avant d'émettre la facture), qui reçoivent une notification. Le brouillon reste privé. | La cuisine doit-elle aussi lire les rapports (retours sur les plats) ? |
| Aucune donnée financière dans les rapports (la facturation y accède par la facture ou la liste « Rapports d'événements »). | — |

## US9 — Achats et préparations
| Hypothèse | Question à poser au client |
|---|---|
| Une **fiche recette** = un produit du catalogue → des ingrédients avec une **quantité par portion**, marquée « complète » par la cuisine. Les portions d'un produit = la quantité de la ligne de devis (couverts, ou pièces pour la pièce montée). Le prototype couvre ~30 ingrédients et les 16 produits préparés du catalogue fictif (au lieu de 1 000 références). | Quelle est la couverture réelle des fiches recettes (le CEO parle de « quelques fiches ») ? Qui les maintient ? |
| **Une recette absente, vide ou non complète bloque le calcul du produit concerné** : son message dit quoi faire et ses ingrédients ne sont pas comptés (jamais de calcul partiel silencieux). Les autres produits sont calculés. Le seed contient 2 produits dans ce cas : « Buffet froid prestige » (incomplète) et « Pièce montée (choux) » (sans fiche). | Que faire des produits sans recette en attendant (saisie manuelle ?) ? |
| Les « Service » et « Livraison » ne se préparent pas : aucune recette attendue. | — |
| Quantité à acheter = nécessaire − stock (jamais négatif). Les ingrédients sous leur stock minimum sont **signalés** à part ; le prototype n'achète pas automatiquement pour reconstituer le minimum. | La cheffe veut-elle que le minimum soit reconstitué dans les bons de commande ? |
| Un **bon de commande par fournisseur** (BC-AAAA-NNNN), en brouillon puis « envoyé » (marquage manuel : le prototype n'envoie aucun e-mail). Aucun prix d'achat dans le prototype. | Les prix d'achat et les délais fournisseurs doivent-ils figurer sur le bon ? |
| La dernière liste générée est mémorisée par période ; le calcul est refait à chaque affichage et les **écarts** (« +12 portions de … », « +2,4 kg de … à acheter ») sont montrés après une modification de commande (US6). | — |
| Les ingrédients (stock des fiches recettes) sont distincts des « articles critiques » de la faisabilité (US4A), qui sont une liste courte à surveiller. | Faut-il fusionner les deux stocks ? |

# V2 — Règles choisies après les retours du 6 novembre et du 4 décembre

Quand une règle ci-dessous contredit une hypothèse plus haut, c’est celle-ci qui s’applique. Les valeurs marquées « réglage » se modifient dans l’écran « Réglages » (CEO seulement).

## Modifier une commande (6.4, remplace une partie de US6)
| Règle choisie | Question à poser au client |
|---|---|
| **Jamais de refus automatique.** Hors délai, la modification part en demande d’accord et l’écran l’annonce avant l’envoi. Délai par défaut : J-7 (réglage). Seule exception : un événement passé ne se modifie plus. | — |
| **Petite modification** : jusqu’à 5 personnes d’écart et 15 pièces par article (réglages), sans toucher à l’horaire, au lieu ni au menu. Elle s’applique tout de suite, même la veille. | Ces deux seuils conviennent-ils ? |
| Au-dessus d’un seuil, le CEO est alerté même si la modification s’applique (assez tôt avant l’événement). | — |
| Le CEO peut **déléguer** l’accord au responsable événementiel ou au commercial (réglage). Une demande qui passe sous le prix minimum ou crée une vente à perte reste réservée au CEO, même en cas de délégation. | — |
| Quand le nombre de personnes change, les plats et le matériel qui suivaient ce nombre le suivent encore ; une quantité décidée à la main ne bouge pas. | — |
| **Qui est prévenu** : les RH seulement si le nombre de personnes nécessaires change, la logistique si le matériel, les véhicules, le lieu ou l’horaire changent, la cuisine si les plats, les couverts ou l’horaire changent. Un contact corrigé n’est signalé qu’à l’équipe de terrain et ne relance aucune validation. | — |
| Seules les validations des équipes touchées repassent « à revalider ». | — |
| Une **note libre** est adressée à une personne désignée, seule à pouvoir la marquer « lue ». | — |

## Propositions du système (6.5)
| Règle choisie | Question à poser au client |
|---|---|
| Aucune IA. 1 serveur pour 25 personnes, 1 cuisinier pour 40, 1 chauffeur et 1 véhicule pour 150 (réglages). Le matériel proposé dépend du type de prestation. | Quels ratios utilise réellement l’entreprise ? |
| Cuisine prête 90 minutes avant le début (réglage). | — |
| La commande fixe les **besoins**, pas les noms. L’absence de noms devient une alerte orange à 3 jours et rouge à 1 jour ; avant, c’est une simple information. | Combien de jours avant les noms sont-ils fixés ? |
| RH, logistique et cuisine valident chacune leur proposition, modifiable avant et après. | — |

## Cuisine (5 et 6.2)
| Règle choisie | Question à poser au client |
|---|---|
| « Production du jour » : plats du jour regroupés par produit, toutes commandes confondues, sans prix. Les boissons, le service et la livraison n’y figurent pas. | — |
| L’écran interroge le serveur toutes les quelques secondes ; aucune action n’est nécessaire. | — |
| « C’est fait » mémorise la quantité. Si la commande augmente ensuite, le plat revient avec la différence à produire. | — |
| Une modification **du jour** reste affichée en haut jusqu’à « J’ai vu ». | — |
| L’impression tient sur une page A4. | — |
| Le brief `docs/brief-tablette-cuisine.md` n’existe pas dans le dépôt : la section 6.2 de la mission a servi de référence. | — |

## Responsable événementiel (6.3)
| Règle choisie | Question à poser au client |
|---|---|
| Voit les événements des 14 prochains jours, les modifications et l’avancement de la cuisine ; valide les propositions. **Aucun montant**, ni dossier commercial, ni facture. | — |
| Lit les demandes de modification, mais ne décide que si le CEO lui délègue ce droit. | Doit-il l’avoir par défaut ? |

## Devis, prix et marge (6.6)
| Règle choisie | Question à poser au client |
|---|---|
| Une ligne **offerte** est une ligne à 0 €, soumise à la même dérogation du CEO qu’un prix sous le minimum. | — |
| Chaque produit a un **coût de revient fictif**, visible du CEO seulement. La vente à perte est interdite sur **l’ensemble** du devis, même avec une dérogation, même pour le CEO. Le commercial lit que le total est trop bas, sans le montant du coût. | Le coût doit-il inclure le personnel et le transport ? |
| Suivi : Envoyé, Accepté, Refusé. « À relancer » se calcule : devis envoyé, sans réponse, date de relance atteinte (7 jours par défaut, réglage). | — |
| Un refus demande un motif et clôt le dossier (statut « Refusé »). | — |
| Le chiffre d’affaires par jour additionne les commandes hors TVA à la date de l’événement, sur 28 jours (CEO seulement). | Date de l’événement ou de la facture ? |

## Contrôles avant départ, tournée et archives (5 et 6.7)
| Règle choisie | Question à poser au client |
|---|---|
| Deux listes : matériel (logistique, chauffeur) et commande (cuisine). Le maître d’hôtel affecté, le responsable événementiel et le CEO peuvent cocher les deux. Une case vaut pour une quantité : si elle change, la ligne est à revérifier. Une liste incomplète avertit **sans bloquer**. | — |
| « Ma tournée du jour » suit l’ordre horaire et ne montre que les livraisons du chauffeur connecté. | — |
| Seul un dossier clôturé ou refusé s’archive, à la main. Il reste retrouvable dans l’onglet « Archives » et peut en sortir. | Faut-il archiver automatiquement après un délai ? |

## Confort de lecture
| Règle choisie | Question à poser au client |
|---|---|
| Couleurs pour daltoniens, taille du texte et tutoriel vu sont mémorisés dans le navigateur, pas dans le compte. Sur un poste partagé, le réglage vaut donc pour tous. | — |
| Le tutoriel n’est proposé qu’une fois par navigateur ; « ? » et « Paramètres » le relancent. | — |

Hors périmètre : canaux d’acquisition, heures de travail, multi-rôles des flexi-jobs, gestion de stock du matériel, photos dans les rapports.
