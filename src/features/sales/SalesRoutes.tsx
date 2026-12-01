import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { LoadingScreen } from '../../components/feedback/LoadingScreen'
import { SalesDetailsPage } from './SalesDetailsPage'
import { SalesListPage } from './SalesListPage'
import { SaleFormPage } from './SaleFormPage'
import { SalePaymentPage } from './SalePaymentPage'
import { SalesProvider } from './SalesProvider'
import '../livestock/livestock.css'
import './sales.css'

const WorkflowRoutes = lazy(async () => {
  const module = await import('../workflows/WorkflowRoutes')
  return { default: module.WorkflowRoutes }
})

export function SalesRoutes({
  demoMode = false,
  pathPrefix = '/sales',
}: {
  demoMode?: boolean
  pathPrefix?: string
}) {
  return (
    <SalesProvider demoMode={demoMode} pathPrefix={pathPrefix}>
      <Routes>
        <Route index element={<SalesListPage />} />
        <Route path="new" element={<SaleFormPage />} />
        <Route path=":saleId/payments/new" element={<SalePaymentPage />} />
        <Route path="customers/*" element={<Suspense fallback={<LoadingScreen label="Loading customers" />}><WorkflowRoutes section="suppliers" contactType="customer" demoMode={demoMode} pathPrefix={`${pathPrefix}/customers`} /></Suspense>} />
        <Route path=":saleId" element={<SalesDetailsPage />} />
        <Route path="*" element={<SalesListPage />} />
      </Routes>
    </SalesProvider>
  )
}
