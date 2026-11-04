// « Valider la commande » (Devis → Commandé) : une liste de contrôles, exécutée côté serveur.
// Chaque contrôle renvoie OK ou un motif bloquant en français. Pour ajouter un contrôle (ex. la faisabilité, US4A),
// on ajoute un élément à ORDER_CHECKS : la fonction validateOrder et la route ne changent pas.

import { formatEuro } from './format'
import { isBlockingStatus, linePriceStatus, type PricedLine } from './pricing'

// Ce que les contrôles peuvent lire. US4A ajoutera ici ce dont la faisabilité a besoin (date, personnes, absences…).
export type OrderContext = {
  event: { startTime: string | null; endTime: string | null }
  lines: readonly PricedLine[]
}

export type CheckResult = { ok: true } | { ok: false; reason: string; details?: string[] }

export type OrderCheck = {
  id: string
  us: string // user story d'origine, pour la traçabilité
  run: (ctx: OrderContext) => CheckResult
}

// US4B (décision de la Phase 2) : on ne valide pas un devis vide.
export const checkQuoteNotEmpty: OrderCheck = {
  id: 'devis_vide',
  us: 'US4B',
  run: ({ lines }) => (lines.length > 0 ? { ok: true } : { ok: false, reason: 'Le devis ne contient aucune ligne', details: ['Ajoutez au moins une ligne au devis avant de valider.'] }),
}

// US4B (décision de la Phase 2) : les horaires sont facultatifs pour passer au devis, obligatoires pour passer à « Commandé ».
export const checkHoursFilled: OrderCheck = {
  id: 'horaires',
  us: 'US4B',
  run: ({ event }) => {
    const missing = [!event.startTime && 'l’heure de début', !event.endTime && 'l’heure de fin'].filter(Boolean)
    return missing.length === 0 ? { ok: true } : { ok: false, reason: `Renseignez ${missing.join(' et ')} sur la fiche du dossier avant de valider.` }
  },
}

// US4B-2 : aucune ligne sous le prix minimum (sauf dérogation accordée du CEO, US4B-3).
export const checkMinimumPrices: OrderCheck = {
  id: 'prix_minimum',
  us: 'US4B-2',
  run: ({ lines }) => {
    const blocking = lines.filter((l) => isBlockingStatus(linePriceStatus(l)))
    if (blocking.length === 0) return { ok: true }
    return {
      ok: false,
      reason: blocking.length === 1 ? 'Une ligne du devis est sous le prix minimum.' : `${blocking.length} lignes du devis sont sous le prix minimum.`,
      details: blocking.map((l) => `${l.label} : ${formatEuro(l.unitPrice)} au lieu d’un minimum de ${formatEuro(l.minPrice)}. Relevez le prix ou demandez une dérogation au CEO.`),
    }
  },
}

// Liste des contrôles, dans l'ordre d'affichage. US4A y ajoutera la faisabilité.
export const ORDER_CHECKS: readonly OrderCheck[] = [checkQuoteNotEmpty, checkHoursFilled, checkMinimumPrices]

export type Blocker = { check: string; reason: string; details: string[] }
export type OrderValidation = { ok: boolean; blockers: Blocker[] }

// Exécute tous les contrôles (sans s'arrêter au premier échec : l'utilisateur voit tout ce qui bloque d'un coup).
export function validateOrder(ctx: OrderContext, checks: readonly OrderCheck[] = ORDER_CHECKS): OrderValidation {
  const blockers: Blocker[] = []
  for (const c of checks) {
    const r = c.run(ctx)
    if (!r.ok) blockers.push({ check: c.id, reason: r.reason, details: r.details ?? [] })
  }
  return { ok: blockers.length === 0, blockers }
}
