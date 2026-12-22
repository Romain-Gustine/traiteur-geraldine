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
  tableau_de_bord: 'Votre page d’accueil. Ce qui demande une décision est en haut, puis les événements jour par jour et le chiffre d’affaires.',
  suivi: 'Tous les événements des 14 prochains jours. Vous voyez d’un coup d’œil lesquels sont prêts et ce qui manque aux autres.',
  modifications: 'Les modifications de commande qui attendent un accord. Vous acceptez, ou vous refusez avec un motif.',
  dossiers: 'Chaque client et sa commande : la demande, le menu, l’équipe, le matériel et le devis, dans un seul écran.',
  catalogue: 'Les plats et les boissons, avec leur prix de vente et leur prix minimum.',
  a_facturer: 'Les événements terminés à facturer, et les factures déjà émises.',
  rapports: 'Ce que les maîtres d’hôtel racontent après chaque événement. Les incidents sont signalés.',
  planning: 'Vos événements : l’heure, le lieu et l’itinéraire. Touchez une carte pour voir le détail.',
  mes_evenements: 'Les événements que vous dirigez. Le jour J, vous les démarrez et vous écrivez le rapport ici.',
  affectations: 'Qui travaille où. Choisissez un événement : l’écran montre d’abord ce qui manque.',
  planning_semaine: 'La semaine de toute l’équipe, jour par jour.',
  absences_rh: 'Les demandes d’absence à accepter ou à refuser.',
  mes_absences: 'Vos demandes de congé, avec leur réponse.',
  cuisine: 'Tous les plats à produire aujourd’hui. Un seul toucher quand c’est fait, et tout le monde le voit.',
  achats: 'Ce qu’il faut préparer et acheter pour les prochains jours, calculé d’après les commandes.',
  reglages: 'Les délais, les seuils et les règles de calcul. Vous pouvez aussi déléguer l’accord des modifications.',
}

// Quand une même section sert autrement à un rôle.
export const ROLE_TEXTS: Partial<Record<Role, Partial<Record<ModuleId, string>>>> = {
  commercial: { dossiers: 'Votre page d’accueil. Chaque client et sa commande dans un seul écran, du premier appel au devis accepté.' },
  responsable_cuisine: { suivi: 'L’avancement de chaque événement. Vous y validez l’heure à laquelle la cuisine doit être prête.' },
  responsable_evenementiel: {
    cuisine: 'L’avancement de la cuisine en direct : ce qui est fait et ce qui reste à produire aujourd’hui.',
    modifications: 'Les modifications demandées sur les commandes. Vous pouvez décider si le CEO vous a délégué ce droit.',
  },
  rh_logistique: { rapports: 'Les rapports des maîtres d’hôtel après chaque événement.' },
}

export const COMMON_STEPS = [
  { id: 'notifications', title: 'Notifications', text: 'La cloche vous prévient quand quelque chose change sur un événement qui vous concerne.' },
  { id: 'roles', title: 'Changer de rôle', text: 'Pour la démonstration : passez d’un métier à l’autre en un clic. Chacun ne voit que ce qui le concerne.' },
  { id: 'parametres', title: 'Paramètres', text: 'Couleurs adaptées aux daltoniens, texte plus grand, et ce tutoriel quand vous voulez.' },
] as const
