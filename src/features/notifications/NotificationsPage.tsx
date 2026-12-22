import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { listNotifications, markAllRead, markRead, type AppNotification } from '../../data/notifications'
import { formatDateTime } from '../../domain/format'
import { canAccessPath, eventPath } from '../../domain/roles'
import { Button, Card, EmptyState, PageHeader, Tabs, buttonClass, usePaged, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// Notifications dans l'application (pas d'e-mail). Ouvertes sur les non lues, le reste dans « Toutes ».
export function NotificationsPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [tab, setTab] = useState<'nouvelles' | 'toutes'>('nouvelles')

  const load = () => listNotifications().then((r) => setItems(r.items)).catch(() => setItems([]))
  useEffect(() => {
    void load()
  }, [])
  const unread = (items ?? []).filter((n) => !n.read).length
  const { shown, more } = usePaged((items ?? []).filter((n) => tab === 'toutes' || !n.read), 8, tab)
  if (!profile) return null

  const read = async (n: AppNotification) => {
    if (n.read) return
    await markRead(n.id).catch(() => undefined)
    setItems((list) => (list ?? []).map((x) => (x.id === n.id ? { ...x, read: true } : x)))
  }
  const all = async () => {
    try {
      await markAllRead()
      toast.success('Toutes les notifications sont marquées comme lues.')
      await load()
    } catch {
      toast.error('Les notifications n’ont pas pu être marquées comme lues. Réessayez.')
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Notifications">{unread > 0 && <Button icon={<CheckCheck className="h-5 w-5" aria-hidden />} onClick={() => void all()}>Tout marquer comme lu</Button>}</PageHeader>
      <Tabs label="Notifications" value={tab} onChange={setTab} tabs={[{ id: 'nouvelles', label: 'Non lues', count: unread }, { id: 'toutes', label: 'Toutes', count: items?.length ?? 0 }]} />
      {items === null ? <p>Chargement…</p> : shown.length === 0 ? (
        <EmptyState title={tab === 'nouvelles' ? 'Vous êtes à jour' : 'Aucune notification'} text="Vous serez prévenu ici dès qu’un événement qui vous concerne change." />
      ) : (
        <ul className="space-y-3">
          {shown.map((n) => (
            <li key={n.id}>
              <Card tone={n.read ? undefined : 'info'}>
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0 flex-1 basis-72">
                    <h2>{n.title}</h2>
                    <ul className="mt-1 text-lg">{n.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
                    <p className="mt-1 text-sm text-muted">{formatDateTime(n.createdAt)}{n.read ? ' · lue' : ''}</p>
                  </div>
                  <div className="flex flex-wrap gap-3 max-sm:w-full max-sm:[&>*]:flex-1">
                    {n.eventId && canAccessPath(profile.role, eventPath(profile.role, n.eventId)) && <Link to={eventPath(profile.role, n.eventId)} onClick={() => void read(n)} className={buttonClass('secondary')}>Ouvrir</Link>}
                    {!n.read && <Button variant="ghost" aria-label={`Marquer comme lue : ${n.title}`} onClick={() => void read(n)}>Marquer comme lue</Button>}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {more}
    </div>
  )
}
