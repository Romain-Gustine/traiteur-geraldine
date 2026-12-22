import { createContext, useContext, useState, type ReactNode } from 'react'

// Paramètres d'affichage de CE navigateur : mémorisés dans localStorage, donc conservés quand on change de rôle.
// localStorage peut être refusé (navigation privée, réglage du navigateur) : l'application fonctionne alors sans mémoire.
export type Preferences = { daltonien: boolean; grandTexte: boolean; tutorielVu: boolean }
const KEY = 'traiteur-geraldine.preferences'
const DEFAULTS: Preferences = { daltonien: false, grandTexte: false, tutorielVu: false }

function read(): Preferences {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Preferences>
    return { daltonien: v.daltonien === true, grandTexte: v.grandTexte === true, tutorielVu: v.tutorielVu === true }
  } catch {
    return DEFAULTS
  }
}

// Tout passe par deux attributs sur <html> : les couleurs et les tailles sont des variables CSS (src/index.css).
function apply(p: Preferences) {
  const d = document.documentElement.dataset
  if (p.daltonien) d.colors = 'daltonien'
  else delete d.colors
  if (p.grandTexte) d.text = 'grande'
  else delete d.text
}

const initial = read()
apply(initial) // avant le premier affichage : pas de changement de couleur visible au chargement

const Ctx = createContext<{ prefs: Preferences; set: (p: Partial<Preferences>) => void } | null>(null)

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(initial)
  const set = (p: Partial<Preferences>) => {
    const next = { ...prefs, ...p }
    setPrefs(next)
    apply(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      // Pas de mémoire disponible : le réglage vaut pour cette visite.
    }
  }
  return <Ctx.Provider value={{ prefs, set }}>{children}</Ctx.Provider>
}

export function usePreferences() {
  const c = useContext(Ctx)
  if (!c) throw new Error('usePreferences doit être utilisé dans un PreferencesProvider')
  return c
}
