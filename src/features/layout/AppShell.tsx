import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LogOut, Menu, X } from 'lucide-react'
import { FIELD_SUBTYPE_LABELS, ROLE_LABELS, modulesForRole } from '../../domain/roles'
import { useAuth } from '../auth/AuthContext'
import { NotificationBell } from '../notifications/NotificationBell'
import { RoleSwitcher } from './RoleSwitcher'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-ui px-3 py-2 ${isActive ? 'bg-accent-soft font-medium text-accent' : 'hover:bg-accent-soft'}`

// Desktop : barre latérale. Mobile : en-tête simple + menu déroulant.
export function AppShell() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  if (!profile) return null

  const modules = modulesForRole(profile.role)
  const roleText = `${ROLE_LABELS[profile.role]}${profile.fieldSubtype ? ` · ${FIELD_SUBTYPE_LABELS[profile.fieldSubtype]}` : ''}`

  const nav = (
    <nav aria-label="Navigation principale" className="space-y-1">
      {modules.map((m) => (
        <NavLink key={m.id} to={m.path} className={linkClass} onClick={() => setOpen(false)}>
          {m.label}
        </NavLink>
      ))}
    </nav>
  )

  const user = (
    <div className="space-y-3 border-t border-line pt-4">
      <p>
        <span className="block font-medium">{profile.firstName} {profile.lastName}</span>
        <span className="block text-sm text-muted">{roleText}</span>
      </p>
      <RoleSwitcher onSwitched={() => setOpen(false)} />
      <button
        type="button"
        onClick={async () => {
          await signOut()
          navigate('/login')
        }}
        className="flex min-h-11 w-full items-center gap-3 rounded-ui border border-line px-3 py-2 hover:bg-accent-soft"
      >
        <LogOut className="h-5 w-5" aria-hidden /> Se déconnecter
      </button>
    </div>
  )

  // Cause du bug « Se déconnecter » hors écran : la barre latérale était un élément flex étiré sur toute la hauteur de la
  // PAGE (min-h-screen + justify-between), donc son bas se retrouvait tout en bas des pages longues (ex. tableau de bord).
  // Correction ici, pour toutes les pages : barre fixe pleine hauteur d'écran (sticky + h-dvh), seule la liste des modules
  // défile si elle est longue ; le bas (Changer de rôle + Se déconnecter) reste toujours visible.
  return (
    <div className="min-h-screen md:flex print:block">
      <aside className="sticky top-0 hidden h-dvh w-[var(--sidebar-w)] shrink-0 flex-col border-r border-line bg-surface p-5 md:flex print:hidden">
        <div className="shrink-0">
          <div className="flex items-start justify-between gap-2">
            <p className="font-display text-3xl font-semibold leading-tight">Traiteur Géraldine</p>
            <NotificationBell key={profile.id} />
          </div>
          <span className="mt-2 block h-px w-12 bg-rule" aria-hidden />
        </div>
        <div className="mt-8 min-h-0 flex-1 overflow-y-auto">{nav}</div>
        <div className="mt-4 shrink-0">{user}</div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-line bg-surface md:hidden print:hidden">
        <div className="flex items-center justify-between px-4 py-2">
          <p className="font-display text-2xl font-semibold">Traiteur Géraldine</p>
          <div className="flex items-center gap-1">
            <NotificationBell key={profile.id} />
            <button
              type="button"
              aria-expanded={open}
              aria-controls="menu-mobile"
              onClick={() => setOpen((o) => !o)}
              className="flex min-h-11 items-center gap-2 rounded-ui px-3 hover:bg-accent-soft"
            >
              {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
              {open ? 'Fermer' : 'Menu'}
            </button>
          </div>
        </div>
        {open && (
          // Le menu tient dans l'écran : les modules défilent, « Changer de rôle » et « Se déconnecter » restent en bas.
          <div id="menu-mobile" className="flex max-h-[calc(100dvh-4rem)] flex-col gap-4 border-t border-line p-4">
            <div className="min-h-0 flex-1 overflow-y-auto">{nav}</div>
            <div className="shrink-0">{user}</div>
          </div>
        )}
      </header>

      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-10">
        <div key={profile.id} className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
