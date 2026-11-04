import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { fetchProfile, type Profile } from '../../data/profiles'
import { supabase } from '../../data/supabase'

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

  useEffect(() => {
    let active = true
    const load = async (userId: string | undefined) => {
      try {
        const p = userId ? await fetchProfile(userId) : null
        if (active) setProfile(p)
      } catch {
        if (active) setProfile(null)
      } finally {
        if (active) setLoading(false)
      }
    }
    supabase.auth.getSession().then(({ data }) => load(data.session?.user.id))
    // Pas d'appel Supabase directement dans le callback (risque de blocage) : on le décale.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => load(session?.user.id), 0)
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn: AuthState['signIn'] = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      return error.message.toLowerCase().includes('invalid')
        ? 'E-mail ou mot de passe incorrect. Vérifiez votre saisie ou demandez à l’administrateur de réinitialiser votre accès.'
        : 'Connexion impossible pour le moment. Vérifiez votre connexion internet puis réessayez.'
    }
    const p = await fetchProfile(data.user.id)
    if (!p) {
      await supabase.auth.signOut()
      return 'Votre compte n’a pas encore de profil. Contactez l’administrateur.'
    }
    setProfile(p)
    return null
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setProfile(null)
  }

  return <AuthContext.Provider value={{ loading, profile, signIn, signOut }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans un AuthProvider')
  return ctx
}
