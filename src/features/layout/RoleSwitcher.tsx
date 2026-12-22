import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronUp, Users } from 'lucide-react'
import { listSwitchAccounts, type SwitchAccount } from '../../data/profiles'
import { accountLabel, canAccessPath, homePath } from '../../domain/roles'
import { useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// « Changer de rôle » : un clic sur un compte ouvre une VRAIE session de ce compte côté serveur (POST /api/session/switch).
// Aucune simulation dans le navigateur : l'API applique les droits du rôle choisi.
// Desktop : la liste s'ouvre vers le haut (le sélecteur est en bas de la barre latérale). Mobile : elle s'ouvre dans le menu.
export function RoleSwitcher({ onSwitched }: { onSwitched?: () => void }) {
  const { profile, switchTo } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [accounts, setAccounts] = useState<SwitchAccount[]>([])
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // La liste est chargée à la première ouverture.
  useEffect(() => {
    if (open && accounts.length === 0) listSwitchAccounts().then(setAccounts).catch(() => undefined)
  }, [open, accounts.length])

  // Ferme la liste avec Échap ou un clic ailleurs.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  if (!profile) return null

  const choose = async (a: SwitchAccount) => {
    if (busy) return
    if (a.id === profile.id) return void setOpen(false)
    setBusy(true)
    try {
      const next = await switchTo(a.id)
      // On reste sur la page si le nouveau rôle y a droit ; sinon, accueil de ce rôle.
      if (!canAccessPath(next.role, location.pathname, next.fieldSubtype)) navigate(homePath(next.role, next.fieldSubtype), { replace: true })
      toast.success(`Vous êtes maintenant connecté en tant que ${accountLabel(next.role, next.fieldSubtype, next.firstName)}`)
      setOpen(false)
      onSwitched?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Le changement de rôle a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 rounded-pill border-2 border-nav-muted px-3.5 text-sm font-semibold hover:bg-nav-hover max-md:min-h-12 md:min-h-10"
      >
        <Users className="h-5 w-5" aria-hidden /> Changer de rôle
        <ChevronUp className={`ml-auto h-5 w-5 transition-transform ${open ? '' : 'rotate-180'}`} aria-hidden />
      </button>
      {open && (
        <ul
          role="menu"
          aria-label="Changer de rôle"
          className="mt-1 max-h-[45vh] overflow-y-auto rounded-ui border-2 border-control bg-surface p-1 text-ink shadow-lg md:max-h-[70vh] md:absolute md:inset-x-0 md:bottom-full md:z-40 md:mb-1 md:mt-0"
        >
          {accounts.map((a) => {
            const current = a.id === profile.id
            return (
              <li key={a.id} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={current}
                  disabled={busy}
                  onClick={() => void choose(a)}
                  className={`flex min-h-12 w-full items-center gap-2 rounded-ui px-2 py-1 text-left leading-tight md:min-h-10 hover:bg-accent-soft disabled:opacity-60 ${current ? 'font-semibold text-accent-ink' : ''}`}
                >
                  <Check className={`h-5 w-5 shrink-0 ${current ? '' : 'invisible'}`} aria-hidden />
                  {accountLabel(a.role, a.fieldSubtype, a.firstName)}
                </button>
              </li>
            )
          })}
          {accounts.length === 0 && <li className="px-3 py-2 text-muted">Chargement…</li>}
        </ul>
      )}
    </div>
  )
}
