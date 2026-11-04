import { Link } from 'react-router-dom'
import { ArrowRight, FilePlus2 } from 'lucide-react'
import { modulesForRole } from '../../domain/roles'
import { Card, EmptyState } from '../../ui'
import { useAuth } from '../auth/AuthContext'

// Accueil de chaque rôle : « Bonjour <Prénom> » + raccourcis vers les modules autorisés.
export function HomePage() {
  const { profile } = useAuth()
  if (!profile) return null
  const modules = modulesForRole(profile.role)
  const available = modules.filter((m) => m.available && m.id !== 'styleguide')
  const soon = modules.filter((m) => !m.available)
  const canCreate = profile.role === 'admin_ceo' || profile.role === 'commercial'

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl md:text-5xl">Bonjour {profile.firstName}</h1>
        <span className="mt-3 block h-px w-14 bg-gold" aria-hidden />
      </div>

      {canCreate && (
        <Link
          to="/dossiers/nouveau"
          className="flex min-h-14 items-center justify-center gap-2 rounded-ui bg-accent px-6 font-medium text-accent-contrast hover:bg-accent-hover md:inline-flex md:min-h-11"
        >
          <FilePlus2 className="h-5 w-5" aria-hidden /> Enregistrer une nouvelle demande
        </Link>
      )}

      {available.length === 0 && soon.length === 0 ? (
        <EmptyState title="Aucun module disponible pour le moment" text="Vos outils arriveront dans une prochaine version. Aucune action n’est nécessaire de votre part." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {available.map((m) => (
            <Link key={m.id} to={m.path} className="group block rounded-ui focus-visible:outline-accent">
              <Card className="flex min-h-24 items-center justify-between group-hover:bg-accent-soft">
                <span className="text-xl font-medium">{m.label}</span>
                <ArrowRight className="h-5 w-5 text-accent" aria-hidden />
              </Card>
            </Link>
          ))}
          {soon.map((m) => (
            <Card key={m.id} className="flex min-h-24 items-center justify-between text-muted">
              <span className="text-xl">{m.label}</span>
              <span className="text-sm">Bientôt disponible</span>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
