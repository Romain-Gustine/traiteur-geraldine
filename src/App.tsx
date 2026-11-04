import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { homePath } from './domain/roles'
import { AuthProvider, useAuth } from './features/auth/AuthContext'
import { RequireAuth, RequireModule } from './features/auth/guards'
import { LoginPage } from './features/auth/LoginPage'
import { CataloguePage } from './features/catalogue/CataloguePage'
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

export default function App() {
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
                <Route element={<RequireModule module="catalogue" />}>
                  <Route path="/catalogue" element={<CataloguePage />} />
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
