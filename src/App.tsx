import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { homePath } from './domain/roles'
import { AuthProvider, useAuth } from './features/auth/AuthContext'
import { RequireAuth, RequireModule } from './features/auth/guards'
import { ServerStartingScreen } from './features/auth/ServerStartingScreen'
import { LoginPage } from './features/auth/LoginPage'
import { AbsencesHrPage } from './features/absences/AbsencesHrPage'
import { MyAbsencesPage } from './features/absences/MyAbsencesPage'
import { PurchaseOrderPage } from './features/purchasing/PurchaseOrderPage'
import { PurchasingPage } from './features/purchasing/PurchasingPage'
import { ReportsListPage } from './features/reports/ReportsListPage'
import { InvoicePage } from './features/billing/InvoicePage'
import { ToInvoicePage } from './features/billing/ToInvoicePage'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { AssignmentDetailPage } from './features/assignments/AssignmentDetailPage'
import { AssignmentsPage } from './features/assignments/AssignmentsPage'
import { WeekPlanningPage } from './features/assignments/WeekPlanningPage'
import { PlanningPage } from './features/planning/PlanningPage'
import { SheetPage } from './features/sheet/SheetPage'
import { NotificationsPage } from './features/notifications/NotificationsPage'
import { CataloguePage } from './features/catalogue/CataloguePage'
import { ChangeRequestsPage } from './features/events/ChangeRequestsPage'
import { EventFormPage } from './features/events/EventFormPage'
import { EventsListPage } from './features/events/EventsListPage'
import { AppShell } from './features/layout/AppShell'
import { StyleguidePage } from './features/styleguide/StyleguidePage'
import { ToastProvider } from './ui'
import { PreferencesProvider } from './features/settings/preferences'
import { SettingsPage } from './features/settings/SettingsPage'
import { KitchenPage } from './features/kitchen/KitchenPage'
import { RevenuePage } from './features/revenue/RevenuePage'
import { DeparturesPage } from './features/ops/DeparturesPage'
import { FollowUpPage } from './features/ops/FollowUpPage'
import { MaterialPage } from './features/ops/MaterialPage'

function RootRedirect() {
  const { profile, loading } = useAuth()
  if (loading) return null
  return <Navigate to={profile ? homePath(profile.role, profile.fieldSubtype) : '/login'} replace />
}

// Si l'API ne répond pas, on affiche l'écran d'attente à la place de toute l'application.
function Routing() {
  const { serverDown, loading, retry } = useAuth()
  if (serverDown) return <ServerStartingScreen retrying={loading} onRetry={retry} />
  return (
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/accueil" element={<RootRedirect />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route element={<RequireModule module="affectations" />}>
                  <Route path="/affectations" element={<AssignmentsPage />} />
                  <Route path="/affectations/:id" element={<AssignmentDetailPage />} />
                </Route>
                <Route element={<RequireModule module="fiche_evenement" />}>
                  <Route path="/fiche/:id" element={<SheetPage />} />
                </Route>
                <Route element={<RequireModule module="planning" />}>
                  <Route path="/planning" element={<PlanningPage />} />
                </Route>
                <Route element={<RequireModule module="mes_evenements" />}>
                  <Route path="/mes-evenements" element={<PlanningPage />} />
                </Route>
                <Route element={<RequireModule module="planning_semaine" />}>
                  <Route path="/planning-semaine" element={<WeekPlanningPage />} />
                </Route>
                <Route element={<RequireModule module="dossiers" />}>
                  <Route path="/dossiers" element={<EventsListPage />} />
                  <Route path="/dossiers/nouveau" element={<EventFormPage />} />
                  <Route path="/dossiers/:id" element={<EventFormPage />} />
                </Route>
                <Route element={<RequireModule module="mes_absences" />}>
                  <Route path="/mes-absences" element={<MyAbsencesPage />} />
                </Route>
                <Route element={<RequireModule module="absences_rh" />}>
                  <Route path="/absences" element={<AbsencesHrPage />} />
                </Route>
                <Route element={<RequireModule module="achats" />}>
                  <Route path="/achats" element={<PurchasingPage />} />
                  <Route path="/achats/bons/:id" element={<PurchaseOrderPage />} />
                </Route>
                <Route element={<RequireModule module="rapports" />}>
                  <Route path="/rapports" element={<ReportsListPage />} />
                </Route>
                <Route element={<RequireModule module="a_facturer" />}>
                  <Route path="/a-facturer" element={<ToInvoicePage />} />
                  <Route path="/factures/:eventId" element={<InvoicePage />} />
                </Route>
                <Route element={<RequireModule module="tableau_de_bord" />}>
                  <Route path="/tableau-de-bord" element={<DashboardPage />} />
                </Route>
                <Route element={<RequireModule module="chiffre_affaires" />}>
                  <Route path="/chiffre-affaires" element={<RevenuePage />} />
                </Route>
                <Route element={<RequireModule module="suivi" />}>
                  <Route path="/suivi" element={<FollowUpPage />} />
                </Route>
                <Route element={<RequireModule module="departs" />}>
                  <Route path="/departs" element={<DeparturesPage />} />
                </Route>
                <Route element={<RequireModule module="materiel" />}>
                  <Route path="/materiel" element={<MaterialPage />} />
                </Route>
                <Route element={<RequireModule module="cuisine" />}>
                  <Route path="/cuisine" element={<KitchenPage />} />
                </Route>
                <Route element={<RequireModule module="reglages" />}>
                  <Route path="/reglages" element={<SettingsPage />} />
                </Route>
                <Route element={<RequireModule module="modifications" />}>
                  <Route path="/modifications" element={<ChangeRequestsPage />} />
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
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <PreferencesProvider>
      <ToastProvider>
        <AuthProvider>
          <Routing />
        </AuthProvider>
      </ToastProvider>
      </PreferencesProvider>
    </BrowserRouter>
  )
}
