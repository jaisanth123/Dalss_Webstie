import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import { ToastProvider } from './context/ToastContext'
import { AppShell } from './components/Navbar'
import { FullScreenLoader, PageLoader, RouteProgress, SplashDone } from './components/LogoLoader'

// Each page is its own chunk: faster first load, and the brand loader plays while a page loads.
const LoginPage = lazy(() => import('./pages/LoginPage'))
const KitchenHome = lazy(() => import('./pages/KitchenHome'))
const PurchasesPage = lazy(() => import('./pages/PurchasesPage'))
const UsedTodayPage = lazy(() => import('./pages/UsedTodayPage'))
const DishesMadePage = lazy(() => import('./pages/DishesMadePage'))
const WastagePage = lazy(() => import('./pages/WastagePage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const StockLevelsPage = lazy(() => import('./pages/StockLevelsPage'))
const StockDetailPage = lazy(() => import('./pages/StockDetailPage'))
const DailyCostReportPage = lazy(() => import('./pages/DailyCostReportPage'))
const DishesRecipesPage = lazy(() => import('./pages/DishesRecipesPage'))
const ManageDishesPage = lazy(() => import('./pages/ManageDishesPage'))
const SuppliersPage = lazy(() => import('./pages/SuppliersPage'))
const StaffPage = lazy(() => import('./pages/StaffPage'))
const AttendancePage = lazy(() => import('./pages/AttendancePage'))

function RequireAuth({ children, managerOnly = false }) {
  const { user, ready, isManager } = useAuth()
  if (!ready) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace />
  if (managerOnly && !isManager) return <Navigate to="/dashboard" replace />
  return children
}

function HomeRedirect() {
  const { user, ready } = useAuth()
  if (!ready) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to="/dashboard" replace />
}

function AppRoutes() {
  const { user, ready } = useAuth()
  return (
    <>
    <RouteProgress />
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        {ready && <SplashDone />}
        <Routes>
          <Route path="/login" element={user ? <HomeRedirect /> : <LoginPage />} />
          <Route path="/" element={<HomeRedirect />} />

          {/* Cook & Store keeper screens (manager can also open them) */}
          <Route path="/kitchen" element={<RequireAuth managerOnly><KitchenHome /></RequireAuth>} />
          <Route path="/purchases" element={<RequireAuth><PurchasesPage /></RequireAuth>} />
          <Route path="/used" element={<RequireAuth><UsedTodayPage /></RequireAuth>} />
          <Route path="/dishes" element={<RequireAuth><DishesMadePage /></RequireAuth>} />
          <Route path="/wastage" element={<RequireAuth><WastagePage /></RequireAuth>} />

          {/* Standard screens (accessible to normal user & manager) */}
          <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
          <Route path="/stock" element={<RequireAuth><StockLevelsPage /></RequireAuth>} />
          <Route path="/stock/:id" element={<RequireAuth><StockDetailPage /></RequireAuth>} />
          <Route path="/report" element={<RequireAuth><DailyCostReportPage /></RequireAuth>} />
          <Route path="/recipes" element={<RequireAuth><DishesRecipesPage /></RequireAuth>} />
          <Route path="/manage-dishes" element={<RequireAuth><ManageDishesPage /></RequireAuth>} />
          <Route path="/suppliers" element={<RequireAuth managerOnly><SuppliersPage /></RequireAuth>} />
          <Route path="/staff" element={<RequireAuth managerOnly><StaffPage /></RequireAuth>} />

          {/* Manager-only screen */}
          <Route path="/attendance" element={<RequireAuth managerOnly><AttendancePage /></RequireAuth>} />

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </Suspense>
    </AppShell>
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DataProvider>
          <ToastProvider>
            <AppRoutes />
            <ToastContainer
              position="top-right"
              autoClose={1000}
              newestOnTop
              closeOnClick
              pauseOnFocusLoss
              draggable
              pauseOnHover
              theme="light"
            />
          </ToastProvider>
        </DataProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
