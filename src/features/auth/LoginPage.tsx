import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { homePath } from '../../domain/roles'
import { Button, Input } from '../../ui'
import { useAuth } from './AuthContext'

// Comptes de démonstration : chargés uniquement en développement (import.meta.env.DEV vaut false en production,
// le bloc est alors retiré du build).
const DemoAccounts = import.meta.env.DEV ? lazy(() => import('./DemoAccounts')) : null

export function LoginPage() {
  const { profile, loading, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!loading && profile) return <Navigate to={homePath(profile.role)} replace />

  const login = async (e: string, p: string) => {
    setSubmitting(true)
    setError(null)
    const message = await signIn(e, p)
    setSubmitting(false)
    if (message) setError(message)
  }

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!email.trim() || !password) {
      setError('Saisissez votre adresse e-mail et votre mot de passe.')
      return
    }
    void login(email, password)
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-5xl">Traiteur Géraldine</h1>
          <span className="mx-auto mt-3 block h-px w-16 bg-rule" aria-hidden />
          <p className="mt-3 text-muted">Espace de travail de l’équipe</p>
        </div>

        <form onSubmit={onSubmit} noValidate className="space-y-5 rounded-ui border border-line bg-surface p-6 shadow-soft">
          <Input label="Adresse e-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="space-y-1">
            <Input
              label="Mot de passe"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button variant="ghost" onClick={() => setShowPassword((s) => !s)} icon={showPassword ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />} aria-pressed={showPassword}>
              {showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            </Button>
          </div>

          {error && (
            <p role="alert" className="rounded-ui border border-danger bg-danger-bg px-4 py-3 text-danger">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" loading={submitting} icon={<LogIn className="h-5 w-5" aria-hidden />} className="w-full">
            {submitting ? 'Connexion en cours…' : 'Se connecter'}
          </Button>
        </form>

        {DemoAccounts && (
          <Suspense fallback={null}>
            <DemoAccounts disabled={submitting} onPick={(e, p) => void login(e, p)} />
          </Suspense>
        )}
      </div>
    </main>
  )
}
