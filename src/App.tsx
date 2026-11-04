import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { isSupabaseConfigured } from './data/supabase'
import { homePath } from './domain/roles'
import { AuthProvider, useAuth } from './features/auth/AuthContext'
import { RequireAuth, RequireModule } from './features/auth/guards'
import { LoginPage } from './features/auth/LoginPage'
import { EventFormPage } from './features/events/EventFormPage'
import { EventsListPage } from './features/events/EventsListPage'
import { HomePage } from './features/home/HomePage'
import { AppShell } from './features/layout/AppShell'
import { StyleguidePage } from './features/styleguide/StyleguidePage'
import { ToastProvider } from './ui'

function RootRedirect() {
  const { profile, loading } = useAuth()
  if (loading) return null
  return <Navigate to={profile ? homePath(profile.role) : '/login'} replace />
}

function MissingConfig() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-4xl">Configuration à compléter</h1>
      <p className="mt-4">
        Le fichier <code>.env.local</code> ne contient pas encore les clés Supabase. Remplissez <code>VITE_SUPABASE_URL</code> et{' '}
        <code>VITE_SUPABASE_ANON_KEY</code>, puis relancez <code>npm run dev</code>. Les étapes sont décrites dans le README.
      </p>
    </main>
  )
}

export default function App() {
  if (!isSupabaseConfigured) return <MissingConfig />
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/accueil" element={<HomePage />} />
                <Route element={<RequireModule module="dossiers" />}>
                  <Route path="/dossiers" element={<EventsListPage />} />
                  <Route path="/dossiers/nouveau" element={<EventFormPage />} />
                  <Route path="/dossiers/:id" element={<EventFormPage />} />
                </Route>
                <Route element={<RequireModule module="styleguide" />}>
                  <Route path="/styleguide" element={<StyleguidePage />} />
                </Route>
                <Route path="*" element={<RootRedirect />} />
              </Route>
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
