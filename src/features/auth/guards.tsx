import { Navigate, Outlet } from 'react-router-dom'
import { canAccessModule, homePath, type ModuleId } from '../../domain/roles'
import { useAuth } from './AuthContext'

// Exige une connexion ; sinon renvoie vers l'écran de connexion.
export function RequireAuth() {
  const { loading, profile } = useAuth()
  if (loading) return <p className="p-8 text-muted">Chargement…</p>
  if (!profile) return <Navigate to="/login" replace />
  return <Outlet />
}

// Exige l'accès à un module ; sinon renvoie vers l'accueil du rôle.
export function RequireModule({ module }: { module: ModuleId }) {
  const { profile } = useAuth()
  if (!profile) return <Navigate to="/login" replace />
  if (!canAccessModule(profile.role, module, profile.fieldSubtype)) return <Navigate to={homePath(profile.role, profile.fieldSubtype)} replace />
  return <Outlet />
}
