// 6.7 : comment le client nous a connus, et statistiques simples par canal.
export const CLIENT_SOURCES = ['facebook', 'instagram', 'site_web', 'recommandation', 'client_fidele', 'salon', 'autre'] as const
export type ClientSource = (typeof CLIENT_SOURCES)[number]
export const CLIENT_SOURCE_LABELS: Record<ClientSource, string> = {
  facebook: 'Facebook', instagram: 'Instagram', site_web: 'Site web', recommandation: 'Recommandation', client_fidele: 'Client fidèle', salon: 'Salon ou foire', autre: 'Autre',
}
export const isClientSource = (v: unknown): v is ClientSource => (CLIENT_SOURCES as readonly unknown[]).includes(v)

const ORDERED = ['commande', 'en_cours', 'cloture']
export type SourceStat = { source: ClientSource | null; label: string; clients: number; files: number; orders: number; rate: number | null }

// Une ligne par canal : clients, dossiers, commandes, et part des dossiers devenus des commandes.
export function sourceStats(clients: readonly { id: string; source: string | null }[], files: readonly { clientId: string | null; status: string }[]): SourceStat[] {
  return [...CLIENT_SOURCES, null]
    .map((source) => {
      const ids = new Set(clients.filter((c) => c.source === source).map((c) => c.id))
      const mine = files.filter((f) => f.clientId && ids.has(f.clientId))
      const orders = mine.filter((f) => ORDERED.includes(f.status)).length
      return { source, label: source ? CLIENT_SOURCE_LABELS[source] : 'Non renseignée', clients: ids.size, files: mine.length, orders, rate: mine.length ? Math.round((orders / mine.length) * 100) : null }
    })
    .filter((s) => s.clients > 0)
    .sort((a, b) => b.orders - a.orders || b.files - a.files)
}
