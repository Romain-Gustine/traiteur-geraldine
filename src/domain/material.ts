// 6.8 : le matériel suit la même logique que la nourriture : besoins par événement, disponibilité, liste à préparer.
import { formatQuantity } from './format'

// Matériel proposé à la commande, par type de prestation. Noms = articles du stock (table critical_items).
const MATERIAL_RULES: readonly { item: string; types: readonly string[]; quantity: (guests: number) => number }[] = [
  { item: 'Chaises', types: ['mariage', 'evenement_entreprise', 'buffet_froid'], quantity: (g) => g },
  { item: 'Tables rondes', types: ['mariage'], quantity: (g) => Math.ceil(g / 8) },
  { item: 'Verres à vin', types: ['mariage'], quantity: (g) => g * 2 },
  { item: 'Nappes blanches', types: ['evenement_entreprise', 'buffet_froid'], quantity: (g) => Math.ceil(g / 8) },
  { item: 'Chafing dishes', types: ['buffet_chaud'], quantity: (g) => Math.ceil(g / 10) },
]
export const suggestMaterial = (guests: number, serviceType: string | null): Record<string, number> =>
  Object.fromEntries(MATERIAL_RULES.filter((r) => serviceType && r.types.includes(serviceType)).map((r) => [r.item, r.quantity(guests)]))

// Quand le nombre de personnes change, une quantité qui suivait la règle la suit encore ; une quantité décidée à la main ne bouge pas.
export function followMaterial(current: Record<string, number>, serviceType: string | null, guestsBefore: number, guestsAfter: number): Record<string, number> {
  const was = suggestMaterial(guestsBefore, serviceType)
  const next = suggestMaterial(guestsAfter, serviceType)
  return Object.fromEntries(Object.entries(current).map(([k, q]) => [k, was[k] === q && next[k] ? next[k] : q]))
}

// Heure de départ de la cuisine centrale : début de l'événement moins le délai réglé par le CEO. Tout doit être prêt à cette heure.
export function departureTime(startTime: string | null, leadMinutes: number): string | null {
  if (!startTime) return null
  const m = Math.max(0, Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5)) - leadMinutes)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export type MaterialNeed = { itemId: string; name: string; unit: string; stock: number; quantity: number; eventId: string; title: string; departure: string | null }
export type MaterialLine = { itemId: string; name: string; unit: string; stock: number; required: number; missing: number; events: { eventId: string; title: string; departure: string | null; quantity: number }[] }

// Liste à préparer pour une journée : un article, sa quantité totale, et le détail par événement. Les manques d'abord.
export function groupMaterial(needs: readonly MaterialNeed[]): MaterialLine[] {
  const byItem = new Map<string, MaterialNeed[]>()
  for (const n of needs) byItem.set(n.itemId, [...(byItem.get(n.itemId) ?? []), n])
  return [...byItem.values()]
    .map((list) => {
      const required = list.reduce((s, n) => s + n.quantity, 0)
      const { itemId, name, unit, stock } = list[0]
      return { itemId, name, unit, stock, required, missing: Math.max(0, required - stock), events: list.map(({ eventId, title, departure, quantity }) => ({ eventId, title, departure, quantity })).sort((a, b) => (a.departure ?? '99').localeCompare(b.departure ?? '99')) }
    })
    .sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0) || a.name.localeCompare(b.name, 'fr'))
}

export const missingMaterialText = (l: Pick<MaterialLine, 'name' | 'stock' | 'required'>): string => `${l.name} : ${formatQuantity(l.stock)} en stock, ${formatQuantity(l.required)} requis`
