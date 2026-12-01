import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense, type ReactNode } from 'react'
import { FarmProvider } from './providers/FarmProvider'
import { useAuth } from './providers/AuthProvider'
import { AppShell } from '../components/layout/AppShell'
import { LoadingScreen } from '../components/feedback/LoadingScreen'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { SignInPage } from '../features/auth/SignInPage'
import { ModulePage, NotFoundPage } from '../features/modules/ModulePage'
import { appModules } from '../features/modules/modules'
import { DemoFarmProvider } from '../features/dashboard/demo/DemoFarmProvider'
import { DashboardDemoPage } from '../features/dashboard/DashboardDemoPage'
import { FarmManagementPage } from '../features/farms/FarmManagementPage'
import { useFarm } from './providers/FarmProvider'
import { RegisterPage } from '../features/auth/RegisterPage'
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage'
import { LivestockRoutes } from '../features/livestock/LivestockRoutes'
import { DemoLivestockProvider } from '../features/livestock/demo/DemoLivestockProvider'
import { DemoPoultryProvider } from '../features/poultry/demo/DemoPoultryProvider'
import { DemoInventoryProvider } from '../features/inventory/demo/DemoInventoryProvider'
import { DemoSalesProvider } from '../features/sales/demo/DemoSalesProvider'
import { DemoPurchasesProvider } from '../features/purchases/demo/DemoPurchasesProvider'
import { DemoWorkflowsProvider } from '../features/workflows/demo/DemoWorkflowsProvider'

const PoultryRoutes = lazy(async () => {
  const module = await import('../features/poultry/PoultryRoutes')
  return { default: module.PoultryRoutes }
})

const InventoryRoutes = lazy(async () => {
  const module = await import('../features/inventory/InventoryRoutes')
  return { default: module.InventoryRoutes }
})

const SalesRoutes = lazy(async () => {
  const module = await import('../features/sales/SalesRoutes')
  return { default: module.SalesRoutes }
})

const PurchasesRoutes = lazy(async () => {
  const module = await import('../features/purchases/PurchasesRoutes')
  return { default: module.PurchasesRoutes }
})

const WorkflowRoutes = lazy(async () => {
  const module = await import('../features/workflows/WorkflowRoutes')
  return { default: module.WorkflowRoutes }
})

const workflowSections = ['production', 'health', 'breeding', 'tasks', 'finance', 'reports']

export function getFarmOnboardingRedirect(
  farmStatus: 'loading' | 'empty' | 'ready' | 'error',
  pathname: string,
): '/onboarding' | '/dashboard' | null {
  if (farmStatus === 'empty' && pathname !== '/onboarding' && pathname !== '/farms') {
    return '/onboarding'
  }
  if (farmStatus === 'ready' && pathname === '/onboarding') {
    return '/dashboard'
  }
  return null
}

function FarmOnboardingGuard() {
  const { status } = useFarm()
  const location = useLocation()

  if (status === 'loading') {
    return <LoadingScreen label="Checking your farm" />
  }
  const redirect = getFarmOnboardingRedirect(status, location.pathname)
  if (redirect) return <Navigate to={redirect} replace />

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  )
}

function ProtectedLayout() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <LoadingScreen label="Restoring your session" />
  }

  if (status !== 'authenticated') {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  }

  return (
    <FarmProvider>
      <FarmOnboardingGuard />
    </FarmProvider>
  )
}

function SignInRoute() {
  const { status } = useAuth()

  if (status === 'loading') {
    return <LoadingScreen label="Checking your session" />
  }

  if (status === 'authenticated') {
    return <Navigate to="/dashboard" replace />
  }

  return <SignInPage />
}

function PublicAuthRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth()

  if (status === 'loading') {
    return <LoadingScreen label="Checking your session" />
  }

  if (status === 'authenticated') {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

function DashboardDemoLayout() {
  return (
    <DemoFarmProvider>
      <DemoLivestockProvider>
        <DemoPoultryProvider>
          <DemoInventoryProvider>
            <DemoPurchasesProvider>
              <DemoSalesProvider>
                <DemoWorkflowsProvider>
                  <AppShell demoMode>
                    <Outlet />
                  </AppShell>
                </DemoWorkflowsProvider>
              </DemoSalesProvider>
            </DemoPurchasesProvider>
          </DemoInventoryProvider>
        </DemoPoultryProvider>
      </DemoLivestockProvider>
    </DemoFarmProvider>
  )
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInRoute />} />
      <Route path="/register" element={<PublicAuthRoute><RegisterPage /></PublicAuthRoute>} />
      <Route path="/forgot-password" element={<PublicAuthRoute><ForgotPasswordPage /></PublicAuthRoute>} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<ProtectedLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/onboarding" element={<FarmManagementPage onboarding />} />
        <Route path="/livestock/*" element={<LivestockRoutes />} />
        <Route
          path="/poultry/*"
          element={<Suspense fallback={<LoadingScreen label="Loading poultry" />}><PoultryRoutes /></Suspense>}
        />
        <Route
          path="/inventory/*"
          element={<Suspense fallback={<LoadingScreen label="Loading inventory" />}><InventoryRoutes /></Suspense>}
        />
        <Route
          path="/sales/*"
          element={<Suspense fallback={<LoadingScreen label="Loading sales" />}><SalesRoutes /></Suspense>}
        />
        <Route
          path="/purchases/*"
          element={<Suspense fallback={<LoadingScreen label="Loading purchases" />}><PurchasesRoutes /></Suspense>}
        />
        {appModules
          .filter((module) => !['/dashboard', '/farms', '/livestock', '/poultry', '/inventory', '/sales', '/purchases', ...workflowSections.map((section) => `/${section}`)].includes(module.path))
          .map((module) => (
            <Route
              key={module.path}
              path={module.path.slice(1)}
              element={<ModulePage module={module} />}
            />
          ))}
        {workflowSections.map((section) => (
          <Route
            key={section}
            path={`/${section}/*`}
            element={<Suspense fallback={<LoadingScreen label={`Loading ${section}`} />}><WorkflowRoutes section={section as 'production' | 'health' | 'breeding' | 'tasks' | 'finance' | 'reports'} pathPrefix={`/${section}`} /></Suspense>}
          />
        ))}
        <Route path="/farms" element={<FarmManagementPage />} />
        <Route path="*" element={<NotFoundPage dashboardPath="/dashboard-demo" />} />
      </Route>
      {import.meta.env.DEV && (
        <Route path="/dashboard-demo" element={<DashboardDemoLayout />}>
          <Route index element={<DashboardDemoPage />} />
          <Route path="dashboard" element={<DashboardDemoPage />} />
          <Route path="farms" element={<FarmManagementPage />} />
          <Route
            path="livestock/*"
            element={<LivestockRoutes demoMode pathPrefix="/dashboard-demo/livestock" />}
          />
          <Route
            path="poultry/*"
            element={
              <Suspense fallback={<LoadingScreen label="Loading poultry demo" />}>
                <PoultryRoutes demoMode pathPrefix="/dashboard-demo/poultry" />
              </Suspense>
            }
          />
          <Route
            path="inventory/*"
            element={
              <Suspense fallback={<LoadingScreen label="Loading inventory demo" />}>
                <InventoryRoutes demoMode pathPrefix="/dashboard-demo/inventory" />
              </Suspense>
            }
          />
          <Route
            path="purchases/*"
            element={
              <Suspense fallback={<LoadingScreen label="Loading purchases demo" />}>
                <PurchasesRoutes demoMode pathPrefix="/dashboard-demo/purchases" />
              </Suspense>
            }
          />
          <Route
            path="sales/*"
            element={
              <Suspense fallback={<LoadingScreen label="Loading sales demo" />}>
                <SalesRoutes demoMode pathPrefix="/dashboard-demo/sales" />
              </Suspense>
            }
          />
          {workflowSections.map((section) => (
            <Route
              key={`demo-${section}`}
              path={`${section}/*`}
              element={<Suspense fallback={<LoadingScreen label={`Loading ${section} demo`} />}><WorkflowRoutes section={section as 'production' | 'health' | 'breeding' | 'tasks' | 'finance' | 'reports'} demoMode pathPrefix={`/dashboard-demo/${section}`} /></Suspense>}
            />
          ))}
          {appModules
            .filter((module) => !['/dashboard', '/farms', '/livestock', '/poultry', '/inventory', '/sales', '/purchases', ...workflowSections.map((section) => `/${section}`)].includes(module.path))
            .map((module) => (
              <Route
                key={`demo-${module.path}`}
                path={module.path.slice(1)}
                element={<ModulePage module={module} dashboardPath="/dashboard-demo" />}
              />
            ))}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      )}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}
