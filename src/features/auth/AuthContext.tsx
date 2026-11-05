import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { fetchCurrentProfile, login, logout, switchSession, type Profile } from '../../data/profiles'
import { ApiError, isServerDown } from '../../data/http'

type AuthState = {
  loading: boolean
  serverDown: boolean // l'API ne répond pas (ex. démarrage à froid de l'hébergeur)
  retry: () => void
  profile: Profile | null
  signIn: (email: string, password: string) => Promise<string | null> // renvoie un message d'erreur ou null
  signOut: () => Promise<void>
  switchTo: (userId: string) => Promise<Profile> // ouvre une vraie session du compte choisi (lève ApiError si refusé)
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [serverDown, setServerDown] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // Au chargement : la session (cookie) est-elle encore valable ? Si l'API ne répond pas, on le dit (jamais de page blanche).
  useEffect(() => {
    let active = true
    setLoading(true)
    fetchCurrentProfile()
      .then((p) => active && (setProfile(p), setServerDown(false)))
      .catch((e) => active && (setProfile(null), setServerDown(isServerDown(e))))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [attempt])

  const signIn: AuthState['signIn'] = async (email, password) => {
    try {
      setProfile(await login(email, password))
      return null
    } catch (e) {
      return e instanceof ApiError ? e.message : 'Connexion impossible pour le moment. Réessayez.'
    }
  }

  const signOut = async () => {
    try {
      await logout()
    } finally {
      setProfile(null)
    }
  }

  const switchTo = async (userId: string) => {
    const next = await switchSession(userId)
    setProfile(next)
    return next
  }

  return <AuthContext.Provider value={{ loading, serverDown, retry: () => setAttempt((n) => n + 1), profile, signIn, signOut, switchTo }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans un AuthProvider')
  return ctx
}
