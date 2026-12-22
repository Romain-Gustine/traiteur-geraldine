import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { listNotifications } from '../../data/notifications'

// Cloche de l'en-tête : compteur de notifications non lues, mis à jour toutes les 30 secondes et à chaque changement d'écran.
export function NotificationBell() {
  const [unread, setUnread] = useState(0)
  const location = useLocation()

  useEffect(() => {
    let active = true
    const load = () => listNotifications().then((r) => active && setUnread(r.unread)).catch(() => undefined)
    void load()
    const timer = setInterval(load, 30_000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [location.pathname])

  return (
    <Link
      to="/notifications"
      aria-label={unread > 0 ? `Notifications : ${unread} non lue${unread > 1 ? 's' : ''}` : 'Notifications : aucune non lue'}
      className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-nav-hover"
    >
      <Bell className="h-6 w-6" aria-hidden />
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1 text-sm font-bold text-accent-contrast">{unread > 99 ? '99+' : unread}</span>
      )}
    </Link>
  )
}
