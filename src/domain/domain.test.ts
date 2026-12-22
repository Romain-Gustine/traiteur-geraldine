import { describe, expect, it } from 'vitest'
import { checkPrepareQuote, getMissingFields, isValidEmail, type EventDraft } from './eventRules'
import { matchesSearch, matchesStatus, sortByDate } from './eventSearch'
import { formatDate, formatEuro, formatTime, parseDecimal } from './format'
import { isValidLine, lineSubtotal, quoteTotal } from './quote'
import { formatReference, isValidReference, parseReference } from './reference'
import { canAccessModule, homePath, modulesForRole, ROLES } from './roles'
import { canTransition, isEditableInPhase1 } from './statuses'

const complete: EventDraft = {
  clientId: 'c1',
  eventDate: '2026-11-20',
  location: 'Rue des Fleurs 12, 1000 Bruxelles',
  guestCount: 80,
  serviceType: 'buffet_froid',
}
const empty: EventDraft = { clientId: null, eventDate: null, location: null, guestCount: null, serviceType: null }

describe('US12-2 champs obligatoires', () => {
  it('un dossier complet n’a aucun champ manquant', () => {
    expect(getMissingFields(complete)).toEqual([])
  })
  it('un brouillon vide signale les 5 champs', () => {
    expect(getMissingFields(empty)).toHaveLength(5)
  })
  it('un lieu composé d’espaces ou un nombre de personnes à 0 comptent comme manquants', () => {
    expect(getMissingFields({ ...complete, location: '   ', guestCount: 0 })).toEqual(['location', 'guestCount'])
  })
  it('valide la forme d’un e-mail', () => {
    expect(isValidEmail('a@b.be')).toBe(true)
    expect(isValidEmail('a@b')).toBe(false)
  })
})

describe('US12-3 passage Demande → Devis', () => {
  it('autorisé si tout est complet', () => {
    expect(checkPrepareQuote('demande', complete)).toEqual({ ok: true })
  })
  it('refusé avec la liste des champs manquants', () => {
    const r = checkPrepareQuote('demande', { ...complete, eventDate: null, clientId: null })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('Client, Date souhaitée')
  })
  it('refusé si le dossier est déjà au stade devis', () => {
    expect(checkPrepareQuote('devis', complete).ok).toBe(false)
  })
  it('transitions de statut en Phase 1', () => {
    expect(canTransition('demande', 'devis')).toBe(true)
    expect(canTransition('devis', 'commande')).toBe(true) // US4B : via « Valider la commande » uniquement
    expect(canTransition('devis', 'en_cours')).toBe(false)
    expect(canTransition('commande', 'devis')).toBe(false)
    expect(isEditableInPhase1('devis')).toBe(true)
    expect(isEditableInPhase1('commande')).toBe(false)
  })
})

describe('US12-5 référence', () => {
  it('formate EV-AAAA-NNNN', () => {
    expect(formatReference(2026, 7)).toBe('EV-2026-0007')
    expect(formatReference(2026, 1234)).toBe('EV-2026-1234')
  })
  it('valide et analyse une référence', () => {
    expect(isValidReference('ev-2026-0007')).toBe(true)
    expect(isValidReference('EV-26-7')).toBe(false)
    expect(parseReference('EV-2026-0042')).toEqual({ year: 2026, counter: 42 })
    expect(parseReference('abc')).toBeNull()
  })
})

describe('US12-3 totaux du devis', () => {
  it('calcule le sous-total d’une ligne', () => {
    expect(lineSubtotal({ quantity: 80, unitPrice: 12.5 })).toBe(1000)
  })
  it('évite les erreurs d’arrondi flottant', () => {
    expect(quoteTotal([{ quantity: 3, unitPrice: 0.1 }, { quantity: 3, unitPrice: 0.2 }])).toBe(0.9)
  })
  it('total d’un devis vide = 0', () => {
    expect(quoteTotal([])).toBe(0)
  })
  it('rejette quantité nulle ou prix négatif', () => {
    expect(isValidLine({ quantity: 0, unitPrice: 5 })).toBe(false)
    expect(isValidLine({ quantity: 2, unitPrice: -1 })).toBe(false)
    expect(isValidLine({ quantity: 2, unitPrice: 0 })).toBe(true)
  })
})

describe('Accès par rôle', () => {
  it('seuls admin_ceo et commercial accèdent aux dossiers', () => {
    expect(canAccessModule('commercial', 'dossiers')).toBe(true)
    expect(canAccessModule('admin_ceo', 'dossiers')).toBe(true)
    expect(canAccessModule('employe_terrain', 'dossiers')).toBe(false)
    expect(canAccessModule('facturation', 'dossiers')).toBe(false)
  })
  it('le guide de style est réservé à admin_ceo', () => {
    expect(canAccessModule('commercial', 'styleguide')).toBe(false)
  })
  it('la navigation ne propose que des modules construits et autorisés pour le rôle', () => {
    for (const role of ROLES) for (const m of modulesForRole(role)) expect(m.roles).toContain(role)
    expect(modulesForRole('admin_ceo').map((m) => m.id)).not.toContain('styleguide') // accessible par son URL seulement
  })
  it('chaque rôle a un accueil qui mène à l’essentiel', () => {
    for (const role of ROLES) if (modulesForRole(role).length > 0) expect(modulesForRole(role).map((m) => m.path)).toContain(homePath(role))
  })
})

describe('Formats belges', () => {
  it('date JJ/MM/AAAA', () => expect(formatDate('2026-11-04')).toBe('04/11/2026'))
  it('heure 24 h', () => expect(formatTime('15:30:00')).toBe('15:30'))
  it('euros avec virgule', () => expect(formatEuro(1234.5).replace(/\s/g, ' ')).toMatch(/^1 234,50 €$/))
})

describe('US12-4 recherche, filtre et tri', () => {
  const ev = { reference: 'EV-2026-0003', status: 'devis' as const, eventDate: '2026-11-20', clientName: 'Élodie Martin Brasserie du Parc' }
  it('trouve par nom de client sans tenir compte des accents ni de la casse', () => {
    expect(matchesSearch(ev, 'elodie')).toBe(true)
    expect(matchesSearch(ev, 'BRASSERIE')).toBe(true)
    expect(matchesSearch(ev, 'dupont')).toBe(false)
  })
  it('trouve par référence et par date JJ/MM/AAAA (partielle acceptée)', () => {
    expect(matchesSearch(ev, 'EV-2026-0003')).toBe(true)
    expect(matchesSearch(ev, '20/11/2026')).toBe(true)
    expect(matchesSearch(ev, '20/11')).toBe(true)
  })
  it('recherche vide = tout', () => expect(matchesSearch(ev, '  ')).toBe(true))
  it('filtre par statut', () => {
    expect(matchesStatus(ev, 'devis')).toBe(true)
    expect(matchesStatus(ev, 'demande')).toBe(false)
    expect(matchesStatus(ev, 'tous')).toBe(true)
  })
  it('trie par date, brouillons sans date en dernier', () => {
    const list = [{ eventDate: null }, { eventDate: '2026-12-01' }, { eventDate: '2026-11-01' }]
    expect(sortByDate(list, 'asc').map((e) => e.eventDate)).toEqual(['2026-11-01', '2026-12-01', null])
    expect(sortByDate(list, 'desc').map((e) => e.eventDate)).toEqual(['2026-12-01', '2026-11-01', null])
  })
})

describe('Saisie décimale', () => {
  it('accepte la virgule belge', () => {
    expect(parseDecimal('12,5')).toBe(12.5)
    expect(parseDecimal(' 8.25 ')).toBe(8.25)
    expect(parseDecimal('abc')).toBeNaN()
    expect(parseDecimal('')).toBeNaN()
  })
})
