import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { listNotifications, markAllRead, markRead, type AppNotification } from '../../data/notifications'
import { formatDateTime } from '../../domain/format'
import { eventPath } from '../../domain/roles'
import { Badge, Button, Card, EmptyState, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// Notifications dans l'application (pas d'e-mail) : liste lue / non lue, avec un lien vers le dossier.
export function NotificationsPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [items, setItems] = useState<AppNotification[] | null>(null)

  const load = () => listNotifications().then((r) => setItems(r.items)).catch(() => setItems([]))
  useEffect(() => {
    void load()
  }, [])
  if (!profile) return null

  const read = async (n: AppNotification) => {
    if (!n.read) {
      await markRead(n.id).catch(() => undefined)
      setItems((list) => (list ?? []).map((x) => (x.id === n.id ? { ...x, read: true } : x)))
    }
  }
  const all = async () => {
    await markAllRead()
    toast.success('Toutes les notifications sont marquées comme lues.')
    await load()
  }
  const unread = (items ?? []).filter((n) => !n.read).length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">Notifications</h1>
        {unread > 0 && <Button icon={<CheckCheck className="h-5 w-5" aria-hidden />} onClick={all}>Tout marquer comme lu</Button>}
      </div>
      {items === null ? (
        <p className="text-muted">Chargement…</p>
      ) : items.length === 0 ? (
        <EmptyState title="Aucune notification" text="Vous serez prévenu ici dès qu’un événement qui vous concerne change." />
      ) : (
        <ul className="space-y-3">
          {items.map((n) => (
            <li key={n.id}>
              <Card className={n.read ? 'bg-page' : 'border-accent'}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="text-xl">{n.title}</h2>
                  {n.read ? <Badge tone="info">Lue</Badge> : <Badge tone="warn">Non lue</Badge>}
                </div>
                <p className="text-sm text-muted">{formatDateTime(n.createdAt)}</p>
                <ul className="mt-2 space-y-1">
                  {n.lines.map((l, i) => <li key={i}>{l}</li>)}
                </ul>
                <div className="mt-3 flex flex-wrap gap-3">
                  {n.eventId && (
                    <Link to={eventPath(profile.role, n.eventId)} onClick={() => read(n)} className="inline-flex min-h-11 items-center rounded-ui border border-line px-4 font-medium text-accent hover:bg-accent-soft">
                      Ouvrir le dossier
                    </Link>
                  )}
                  {!n.read && <Button variant="ghost" onClick={() => read(n)}>Marquer comme lue</Button>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
