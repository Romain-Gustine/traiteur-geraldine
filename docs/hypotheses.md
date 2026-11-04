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
