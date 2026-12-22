import { describe, expect, it } from 'vitest'
import { issuesOf, type Followed } from './followUp'

const ready: Followed = {
  eventDate: '2026-12-20', staffed: true, proposals: { rh: 'validee', logistique: 'validee', cuisine: 'validee' },
  checklists: [{ id: 'logistique', done: 2, total: 2, complete: true }], changesPending: 0, unreadNotes: 0,
}

describe('6.3 : points à regarder sur un événement', () => {
  it('ne signale rien quand tout est prêt', () => expect(issuesOf(ready, '2026-12-20')).toEqual([]))
  it('6.5 : un événement lointain sans noms affectés n’est pas une alerte', () => {
    expect(issuesOf({ ...ready, staffed: false }, '2026-12-10')).toEqual([])
    expect(issuesOf({ ...ready, staffed: false }, '2026-12-17')[0].level).toBe('warn')
    expect(issuesOf({ ...ready, staffed: false }, '2026-12-19')[0].level).toBe('danger')
  })
  it('signale les contrôles avant départ le jour J seulement', () => {
    const e: Followed = { ...ready, checklists: [{ id: 'logistique', done: 1, total: 4, complete: false }] }
    expect(issuesOf(e, '2026-12-19')).toEqual([])
    expect(issuesOf(e, '2026-12-20')[0].text).toBe('Matériel chargé : 1 sur 4')
  })
  it('distingue « à revalider » (attention) de « à valider » (simple information)', () => {
    expect(issuesOf({ ...ready, proposals: { rh: 'a_revalider', logistique: 'validee', cuisine: 'a_valider' } }, '2026-12-10').map((i) => i.level)).toEqual(['warn', 'info'])
  })
})
