import type { ModuleId, Role } from '../../domain/roles'

// TOUS LES TEXTES DU TUTORIEL SONT ICI. Une ou deux phrases courtes par étape, sans jargon.
// `data-tour` dans le menu = l'identifiant de l'étape (identifiant du module, ou l'un des identifiants communs ci-dessous).

export const WELCOME = {
  title: 'Voulez-vous un petit tutoriel ?',
  text: 'Moins d’une minute pour découvrir votre menu.',
  yes: 'Oui, montrez-moi',
  no: 'Non merci',
  refused: 'Vous pourrez le revoir dans Paramètres.',
}

export const SECTION_TEXTS: Partial<Record<ModuleId, string>> = {
  tableau_de_bord: 'Votre page d’accueil : le chiffre d’affaires, puis ce qui demande une décision, puis les événements jour par jour.',
  suivi: 'Votre page d’accueil. Tous les événements des 14 prochains jours : lesquels sont prêts, et ce qui manque aux autres.',
  departs: 'Les livraisons du jour. Avant chaque départ, deux listes se cochent : la cuisine et le matériel.',
  modifications: 'Les prix sous le minimum et les modifications tardives attendent votre accord. Vous acceptez, ou vous refusez avec un motif.',
  dossiers: 'Chaque client et sa commande, de la prospection à la clôture : la demande, le devis et les ressources.',
  catalogue: 'Les plats et les boissons, avec leurs prix et l’historique des changements.',
  a_facturer: 'La facture se crée toute seule quand un événement est clôturé. Vous la vérifiez, vous l’exportez, vous la transmettez.',
  rapports: 'Ce que les maîtres d’hôtel racontent après chaque événement, avec les photos et les incidents.',
  planning: 'Vos heures, le lieu et l’itinéraire. Touchez une carte pour voir le détail.',
  mes_evenements: 'Les événements que vous dirigez. Le jour J, vous les démarrez et vous écrivez le rapport ici.',
  affectations: 'Qui travaille sur quel événement. Choisissez un événement : l’écran montre d’abord ce qui manque.',
  planning_semaine: 'La semaine jour par jour. « Équipe et heures » montre qui fait quoi, et vous y encodez les heures de chacun.',
  absences_rh: 'Les demandes d’absence à accepter ou à refuser. Un congé validé bloque les affectations.',
  materiel: 'Le matériel à préparer chaque jour, et ce qui manque en stock.',
  mes_absences: 'Vos demandes de congé, avec leur réponse.',
  cuisine: 'Les plats à préparer, jour par jour : la quantité, et l’heure à laquelle ils doivent être prêts.',
  achats: 'Ce qu’il faut produire et acheter pour les prochains jours, calculé d’après les commandes.',
  reglages: 'Les délais de l’entreprise : modification d’une commande, départ de la cuisine, relance d’un client.',
}

// Quand une même section sert autrement à un rôle.
export const ROLE_TEXTS: Partial<Record<Role, Partial<Record<ModuleId, string>>>> = {
  commercial: { dossiers: 'Votre page d’accueil. Chaque client et sa commande, du premier contact à la commande. Les clients à relancer sont signalés.' },
  responsable_cuisine: {
    achats: 'Votre page d’accueil : ce qu’il faut produire et acheter pour les prochains jours, calculé d’après les commandes.',
    departs: 'Avant chaque départ, vous cochez les plats prêts. Une liste incomplète déclenche un avertissement.',
  },
  responsable_evenementiel: { departs: 'Les livraisons du jour. Vous pouvez aussi vérifier la liste de la cuisine avant le départ.' },
  rh_logistique: {
    departs: 'Avant chaque départ, vous cochez le matériel chargé. Une liste incomplète déclenche un avertissement.',
    rapports: 'Les incidents qui vous concernent : livraison, matériel et personnel.',
  },
  maitre_hotel: { rapports: 'Les rapports de vos événements, avec leurs photos et leurs incidents.' },
}

// Le chauffeur a une tournée, pas des événements.
export const DRIVER_PLANNING = 'Votre tournée du jour : chaque livraison dans l’ordre, avec l’adresse, le contact et l’itinéraire.'

export const COMMON_STEPS = [
  { id: 'notifications', title: 'Notifications', text: 'La cloche vous prévient quand quelque chose change sur un événement qui vous concerne.' },
  { id: 'roles', title: 'Changer de rôle', text: 'Pour la démonstration : passez d’un métier à l’autre en un clic. Chacun ne voit que ce qui le concerne.' },
  { id: 'parametres', title: 'Paramètres', text: 'Couleurs adaptées aux daltoniens, texte plus grand, et ce tutoriel quand vous voulez.' },
] as const
