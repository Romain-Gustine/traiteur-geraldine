import { describe, expect, it } from 'vitest'
import { checkFeasibility, suggestNeeds, type Demand, type Supply } from './feasibility'
import { kitchenCapacity } from './kitchen'
import { checkFeasibility as feasibilityCheck, validateOrder, WAIVABLE_CHECKS } from './orderValidation'

const supply = (over: Partial<Supply> = {}): Supply => ({
  staff: { serveur: 10, chauffeur: 3, ...over.staff },
  flexi: over.flexi ?? 0,
  vehicles: over.vehicles ?? 4,
  items: over.items ?? { chaises: { name: 'Chaises', unit: 'pièce', stock: 100 } },
})
const demand = (ref: string, guests: number, items: Record<string, number> = {}): Demand => ({ eventId: ref, reference: ref, needs: suggestNeeds(guests), items })

describe('US4A : proposition des besoins', () => {
  it('1 serveur pour 25 personnes, 1 chauffeur et 1 véhicule par tranche de 150', () => {
    expect(suggestNeeds(125)).toEqual({ serveur: 5, chauffeur: 1, vehicule: 1 })
    expect(suggestNeeds(151)).toEqual({ serveur: 7, chauffeur: 2, vehicule: 2 })
  })
  it('même pour 2 couverts, il faut au moins une personne par type, et jamais de cuisinier (6.1)', () => {
    expect(suggestNeeds(2)).toEqual({ serveur: 1, chauffeur: 1, vehicule: 1 })
  })
  it('une livraison seule n’a pas besoin de serveurs', () => {
    expect(suggestNeeds(200, 'livraison').serveur).toBe(0)
  })
})

describe('US4A : contrôle de faisabilité', () => {
  it('tout est disponible : vert', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 50)], supply())
    expect(r.level).toBe('vert')
    expect(r.shortages).toEqual([])
  })
  it('message précis quand des serveurs manquent', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 125)], supply({ staff: { serveur: 3, chauffeur: 3 } }))
    expect(r.level).toBe('rouge')
    expect(r.messages).toEqual(['Il manque 2 serveurs le 14/11 : 3 disponibles, 5 requis'])
  })
  it('cumule les autres dossiers du même jour', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 125), demand('B', 125)], supply({ staff: { serveur: 8, chauffeur: 3 } }))
    expect(r.messages[0]).toContain('Il manque 2 serveurs le 14/11 : 8 disponibles, 10 requis')
    expect(r.messages[0]).toContain('autres dossiers du jour')
  })
  it('les flexi-jobs disponibles comblent les manques (orange), mais pas au-delà', () => {
    const ok = checkFeasibility('2026-11-14', [demand('A', 125)], supply({ staff: { serveur: 3, chauffeur: 3 }, flexi: 2 }))
    expect(ok.level).toBe('orange')
    expect(ok.flexiUsed).toBe(2)
    expect(ok.label).toContain('2 flexi-jobs')
    const ko = checkFeasibility('2026-11-14', [demand('A', 125)], supply({ staff: { serveur: 3, chauffeur: 3 }, flexi: 1 }))
    expect(ko.level).toBe('rouge')
    expect(ko.messages[0]).toContain('Il manque 1 serveur le 14/11 : 4 disponibles, 5 requis')
  })
  it('un même flexi-job n’est pas compté deux fois pour deux types', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 125)], supply({ staff: { serveur: 4, chauffeur: 0 }, flexi: 1 }))
    expect(r.shortages.map((s) => s.resource)).toEqual(['chauffeur'])
  })
  it('véhicules : manque signalé', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 300), demand('B', 300)], supply({ staff: { serveur: 99, chauffeur: 99 }, vehicles: 3 }))
    expect(r.messages).toEqual(['Il manque 1 véhicule le 14/11 : 3 disponibles, 4 requis (en cumulant les autres dossiers du jour)'])
  })
  it('stock critique : cumul des dossiers du jour', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 20, { chaises: 70 }), demand('B', 20, { chaises: 50 })], supply())
    expect(r.shortages[0]).toMatchObject({ resource: 'article', missing: 20 })
    expect(r.messages[0]).toContain('Stock insuffisant pour « Chaises »')
  })
  it('6.1 : la cuisine se raisonne par jour de production, toutes commandes confondues', () => {
    const r = checkFeasibility('2026-11-14', [demand('A', 100), demand('B', 100)], { ...supply(), kitchen: kitchenCapacity('2026-11-14', 200, 3) })
    expect(r.level).toBe('rouge')
    expect(r.shortages).toHaveLength(1)
    expect(r.messages[0]).toContain('Cuisine centrale : il manque 1 cuisinier le 14/11')
  })
  it('orange quand tout est juste suffisant (aucune marge)', () => {
    expect(checkFeasibility('2026-11-14', [demand('A', 50)], supply({ staff: { serveur: 2, chauffeur: 3 } })).level).toBe('orange')
  })
})

describe('US4A : manque existant et dossier qui n’utilise pas la ressource', () => {
  it('ne reproche pas au dossier examiné un manque sur une ressource dont il n’a pas besoin', () => {
    const forced = { ...demand('A', 20, { chaises: 120 }) }
    const other = { ...demand('B', 20), needs: { serveur: 1, chauffeur: 1, vehicule: 1 } }
    const all = checkFeasibility('2026-11-14', [forced, other], supply())
    expect(all.shortages).toHaveLength(1) // vue du tableau de bord : le manque du jour est rapporté
    expect(checkFeasibility('2026-11-14', [forced, other], supply(), 'B').shortages).toEqual([])
    expect(checkFeasibility('2026-11-14', [forced, other], supply(), 'A').shortages).toHaveLength(1)
  })
})

describe('US4A : contrôle intégré à la validation de commande', () => {
  const lines = [{ id: 'l', label: 'Buffet', unitPrice: 25, minPrice: 20, override: null }]
  const event = { startTime: '12:00', endTime: '16:00' }
  const short = checkFeasibility('2026-11-14', [demand('A', 125)], supply({ staff: { serveur: 3, chauffeur: 3 } }))

  it('bloque avec le motif précis', () => {
    const v = validateOrder({ event, lines, feasibility: short })
    expect(v.ok).toBe(false)
    expect(v.blockers[0]).toMatchObject({ check: 'faisabilite', reason: 'Il manque 2 serveurs le 14/11 : 3 disponibles, 5 requis' })
  })
  it('le forçage ne lève que la faisabilité : prix, horaires et devis vide restent bloquants', () => {
    expect(validateOrder({ event, lines, feasibility: short }, undefined, ['faisabilite']).ok).toBe(true)
    const tooLow = [{ ...lines[0], unitPrice: 10 }]
    const v = validateOrder({ event: { startTime: null, endTime: null }, lines: tooLow, feasibility: short }, undefined, ['faisabilite', 'prix_minimum', 'horaires'])
    expect(v.blockers.map((b) => b.check)).toEqual(['horaires', 'prix_minimum']) // seule la faisabilité peut être levée
    expect(validateOrder({ event, lines: [], feasibility: short }, undefined, ['faisabilite', 'devis_vide']).blockers.map((b) => b.check)).toEqual(['devis_vide'])
  })
  it('la faisabilité est le seul contrôle forçable', () => {
    expect(WAIVABLE_CHECKS).toEqual([feasibilityCheck.id])
  })
})
