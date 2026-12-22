// Prix minimum et dérogations (US4B). Règles pures : comparaisons en centimes entiers, sans accès base ni réseau.

const toCents = (euros: number): number => Math.round(euros * 100)

// Dérogation portant sur UN prix précis de la ligne : si le prix change, elle ne s'applique plus (US4B-3).
export type PriceOverride = {
  status: 'demandee' | 'accordee'
  price: number // prix (€) pour lequel la dérogation est demandée ou accordée
}

// 6.3 : motifs d'une dérogation, demandée depuis la ligne du devis et accordée par le CEO seul.
export const OVERRIDE_KINDS = ['cadeau', 'client_particulier', 'autre'] as const
export type OverrideKind = (typeof OVERRIDE_KINDS)[number]
export const OVERRIDE_KIND_LABELS: Record<OverrideKind, string> = { cadeau: 'Cadeau au client', client_particulier: 'Client particulier', autre: 'Autre raison' }
export const isOverrideKind = (v: unknown): v is OverrideKind => (OVERRIDE_KINDS as readonly unknown[]).includes(v)

export type PricedLine = {
  id: string
  label: string
  unitPrice: number
  minPrice: number
  override: PriceOverride | null
}

// ok = au moins égal au minimum ; below_min = sous le minimum ; requested = sous le minimum, dérogation demandée ;
// waived = sous le minimum, dérogation accordée pour ce prix.
export type LinePriceStatus = 'ok' | 'below_min' | 'requested' | 'waived'

// US4B-1 : le prix minimum ne peut pas dépasser le prix de vente.
export function checkPriceRange(salePrice: number, minPrice: number): { ok: true } | { ok: false; reason: string } {
  if (!Number.isFinite(salePrice) || !Number.isFinite(minPrice) || salePrice < 0 || minPrice < 0) {
    return { ok: false, reason: 'Indiquez un prix de vente et un prix minimum de 0 € ou plus.' }
  }
  if (toCents(minPrice) > toCents(salePrice)) {
    return { ok: false, reason: 'Le prix minimum ne peut pas dépasser le prix de vente. Baissez le minimum ou relevez le prix de vente.' }
  }
  return { ok: true }
}

// US4B-2 / US4B-3 : situation d'une ligne par rapport au prix minimum.
export function linePriceStatus(line: PricedLine): LinePriceStatus {
  if (!isBelowMin(line)) return 'ok'
  const o = line.override
  if (o && toCents(o.price) === toCents(line.unitPrice)) return o.status === 'accordee' ? 'waived' : 'requested'
  return 'below_min'
}

// US4B-2 : une ligne bloque la validation tant qu'elle est sous le minimum sans dérogation valide.
export const isBlockingStatus = (s: LinePriceStatus): boolean => s === 'below_min' || s === 'requested'

// US4B-3 : une dérogation ne peut être demandée ou accordée que pour une ligne réellement sous le minimum.
export const isBelowMin = (line: Pick<PricedLine, 'unitPrice' | 'minPrice'>): boolean => toCents(line.unitPrice) < toCents(line.minPrice)
