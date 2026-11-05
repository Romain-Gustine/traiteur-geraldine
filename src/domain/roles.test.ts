import { describe, expect, it } from 'vitest'
import { accountLabel, canAccessPath, homePath, modulesForRole, ROLES } from './roles'

// Changement de rôle en un clic : on reste sur la page si le nouveau rôle y a droit, sinon accueil du rôle.
describe('canAccessPath', () => {
  it('l’accueil de chaque rôle lui est toujours accessible', () => {
    for (const role of ROLES) expect(canAccessPath(role, homePath(role))).toBe(true)
  })
  it('chaque entrée de navigation est accessible à son rôle, et ses pages de détail aussi', () => {
    for (const role of ROLES) for (const m of modulesForRole(role)) {
      expect(canAccessPath(role, m.path)).toBe(true)
      expect(canAccessPath(role, `${m.path}/abc`)).toBe(true)
    }
  })
  it('les notifications sont ouvertes à tous', () => {
    for (const role of ROLES) expect(canAccessPath(role, '/notifications')).toBe(true)
  })
  it('refuse les pages d’un autre rôle, y compris les pages de détail', () => {
    expect(canAccessPath('employe_terrain', '/tableau-de-bord')).toBe(false)
    expect(canAccessPath('employe_terrain', '/dossiers/12')).toBe(false)
    expect(canAccessPath('commercial', '/a-facturer')).toBe(false)
    expect(canAccessPath('facturation', '/factures/12')).toBe(true)
    expect(canAccessPath('commercial', '/factures/12')).toBe(false)
  })
  it('une adresse inconnue ou un simple préfixe de texte n’est pas accepté', () => {
    expect(canAccessPath('admin_ceo', '/dossiersx')).toBe(false)
    expect(canAccessPath('admin_ceo', '/nimporte-quoi')).toBe(false)
  })
})

describe('accountLabel', () => {
  it('rôle + prénom ; le sous-type remplace « Employé de terrain »', () => {
    expect(accountLabel('commercial', null, 'Sophie')).toBe('Commercial — Sophie')
    expect(accountLabel('employe_terrain', 'chauffeur', 'Luc')).toBe('Chauffeur — Luc')
  })
})
