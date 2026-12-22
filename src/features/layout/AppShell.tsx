import { useCallback, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { CircleHelp, LogOut, Menu, Settings, X } from 'lucide-react'
import { FIELD_SUBTYPE_LABELS, ROLE_LABELS, SECTIONS, SECTION_LABELS, modulesForRole } from '../../domain/roles'
import { useAuth } from '../auth/AuthContext'
import { NotificationBell } from '../notifications/NotificationBell'
import { PreferencesModal } from '../settings/PreferencesModal'
import { usePreferences } from '../settings/preferences'
import { Tutorial } from '../tutorial/Tutorial'
import { Welcome } from '../tutorial/Welcome'
import { MODULE_ICONS } from './moduleIcons'
import { RoleSwitcher } from './RoleSwitcher'

const item = 'flex w-full items-center gap-3 rounded-ui px-3 text-left max-md:min-h-12 md:min-h-[var(--nav-h)]'
const linkClass = ({ isActive }: { isActive: boolean }) => `${item} ${isActive ? 'bg-accent font-semibold text-accent-contrast' : 'hover:bg-accent-soft'}`

// Ordinateur : barre latérale fixe, pleine hauteur, entièrement visible à 768 px de haut (tailles resserrées par index.css).
// Téléphone : en-tête simple + menu plein écran. Seul le milieu du menu défile ; « Changer de rôle » reste toujours visible.
export function AppShell() {
  const { profile, signOut } = useAuth()
  const { prefs, set } = usePreferences()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const [tutorial, setTutorial] = useState(false)
  const endTutorial = useCallback(() => setTutorial(false), [])
  if (!profile) return null

  const modules = modulesForRole(profile.role, profile.fieldSubtype)
  const sections = SECTIONS.map((id) => ({ id, modules: modules.filter((m) => m.section === id) })).filter((s) => s.modules.length > 0)
  const roleText = profile.fieldSubtype ? FIELD_SUBTYPE_LABELS[profile.fieldSubtype] : ROLE_LABELS[profile.role]
  const startTutorial = () => {
    setSettings(false)
    set({ tutorielVu: true })
    setTutorial(true)
  }

  const nav = (
    <nav aria-label="Navigation principale" className="space-y-[var(--nav-gap)]">
      {sections.map((s) => (
        <div key={s.id}>
          {sections.length > 1 && <p className="px-3 text-sm font-semibold leading-[var(--nav-label)] text-muted">{SECTION_LABELS[s.id]}</p>}
          {s.modules.map((m) => {
            const Icon = MODULE_ICONS[m.id]
            return (
              <NavLink key={m.id} to={m.path} data-tour={m.id} className={linkClass} onClick={() => setOpen(false)}>
                <Icon className="h-5 w-5 shrink-0" aria-hidden /> {m.label}
              </NavLink>
            )
          })}
        </div>
      ))}
    </nav>
  )

  const user = (
    <div className="space-y-1 border-t-2 border-line pt-2">
      <p className="px-3 pb-1 leading-tight">
        <span className="font-semibold">{profile.firstName} {profile.lastName}</span>
        <span className="block text-sm text-muted">{roleText}</span>
      </p>
      <div data-tour="roles"><RoleSwitcher onSwitched={() => setOpen(false)} /></div>
      <button type="button" data-tour="parametres" onClick={() => setSettings(true)} className={`${item} hover:bg-accent-soft`}>
        <Settings className="h-5 w-5 shrink-0" aria-hidden /> Paramètres
      </button>
      <button
        type="button"
        onClick={async () => {
          await signOut()
          navigate('/login')
        }}
        className={`${item} hover:bg-accent-soft`}
      >
        <LogOut className="h-5 w-5 shrink-0" aria-hidden /> Se déconnecter
      </button>
    </div>
  )

  const tools = (
    <div className="flex items-center">
      <button type="button" aria-label="Lancer le tutoriel" title="Tutoriel" onClick={startTutorial} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-ui hover:bg-accent-soft">
        <CircleHelp className="h-6 w-6" aria-hidden />
      </button>
      <span data-tour="notifications"><NotificationBell key={profile.id} /></span>
    </div>
  )

  return (
    <div className="min-h-screen md:flex print:block">
      <aside className="sticky top-0 hidden h-dvh w-[var(--sidebar-w)] shrink-0 flex-col border-r-2 border-line bg-surface px-3 py-2 md:flex print:hidden">
        <div className="flex shrink-0 items-center justify-between gap-1 pl-3">
          <p className="font-display text-2xl font-bold leading-[1.05]">Traiteur Géraldine</p>
          {tools}
        </div>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">{nav}</div>
        <div className="shrink-0 pt-1">{user}</div>
      </aside>

      <header className="sticky top-0 z-30 border-b-2 border-line bg-surface md:hidden print:hidden">
        <div className="flex items-center justify-between gap-2 py-1.5 pl-4 pr-2">
          <p className="font-display text-xl font-bold leading-tight">Traiteur Géraldine</p>
          <div className="flex shrink-0 items-center">
            {tools}
            <button type="button" aria-expanded={open} aria-controls="menu-mobile" onClick={() => setOpen((o) => !o)} className="flex min-h-12 items-center gap-2 rounded-ui px-2 font-semibold hover:bg-accent-soft">
              {open ? <X className="h-6 w-6" aria-hidden /> : <Menu className="h-6 w-6" aria-hidden />}
              {open ? 'Fermer' : 'Menu'}
            </button>
          </div>
        </div>
        {open && (
          <div id="menu-mobile" className="flex h-[calc(100dvh-4rem)] flex-col gap-3 border-t-2 border-line p-3">
            <div className="min-h-0 flex-1 overflow-y-auto">{nav}</div>
            <div className="shrink-0">{user}</div>
          </div>
        )}
      </header>

      <main className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-6">
        <div key={profile.id} className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      <PreferencesModal open={settings} onClose={() => setSettings(false)} onTutorial={startTutorial} />
      {!prefs.tutorielVu && !tutorial && <Welcome onYes={startTutorial} onNo={() => set({ tutorielVu: true })} />}
      {tutorial && <Tutorial role={profile.role} subtype={profile.fieldSubtype} onClose={endTutorial} setMenuOpen={setOpen} />}
    </div>
  )
}
