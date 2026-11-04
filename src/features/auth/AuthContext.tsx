import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { fetchCurrentProfile, login, logout, type Profile } from '../../data/profiles'
import { ApiError } from '../../data/http'

type AuthState = {
  loading: boolean
  profile: Profile | null
  signIn: (email: string, password: string) => Promise<string | null> // renvoie un message d'erreur ou null
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)

  // Au chargement : la session (cookie) est-elle encore valable ?
  useEffect(() => {
    let active = true
    fetchCurrentProfile()
      .then((p) => active && setProfile(p))
      .catch(() => active && setProfile(null))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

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

  return <AuthContext.Provider value={{ loading, profile, signIn, signOut }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans un AuthProvider')
  return ctx
}
