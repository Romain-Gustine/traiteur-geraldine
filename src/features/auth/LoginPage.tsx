import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { homePath } from '../../domain/roles'
import { Alert, Button, Input } from '../../ui'
import { useAuth } from './AuthContext'
import DemoAccounts from './DemoAccounts'

export function LoginPage() {
  const { profile, loading, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!loading && profile) return <Navigate to={homePath(profile.role, profile.fieldSubtype)} replace />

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
    <main className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="grid w-full max-w-5xl gap-6 lg:grid-cols-[2fr_3fr] lg:items-start">
        <div className="space-y-5">
          <div className="max-lg:text-center lg:pt-2">
            <h1 className="text-[2.75rem]">Traiteur Géraldine</h1>
            <p className="mt-2 text-lg">Espace de travail de l’équipe</p>
          </div>
          <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-ui border border-line bg-surface p-5 shadow-soft md:p-6">
            <Input label="Adresse e-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            <div className="space-y-1">
              <Input label="Mot de passe" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button variant="ghost" onClick={() => setShowPassword((s) => !s)} icon={showPassword ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />} aria-pressed={showPassword}>
                {showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              </Button>
            </div>
            {error && <Alert live tone="danger">{error}</Alert>}
            <Button type="submit" variant="primary" loading={submitting} icon={<LogIn className="h-5 w-5" aria-hidden />} className="w-full">
              {submitting ? 'Connexion en cours…' : 'Se connecter'}
            </Button>
          </form>
        </div>
        <DemoAccounts disabled={submitting} onPick={(e, p) => void login(e, p)} />
      </div>
    </main>
  )
}
