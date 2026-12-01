import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { LoadingScreen } from '../../components/feedback/LoadingScreen'
import { PurchasesProvider } from './PurchasesProvider'
import { PurchasesListPage } from './PurchasesListPage'
import { PurchaseFormPage } from './PurchaseFormPage'
import { PurchaseDetailsPage } from './PurchaseDetailsPage'
import { PurchasePaymentPage } from './PurchasePaymentPage'
import '../livestock/livestock.css'
import '../sales/sales.css'
import './purchases.css'

const WorkflowRoutes = lazy(async () => {
  const module = await import('../workflows/WorkflowRoutes')
  return { default: module.WorkflowRoutes }
})

export function PurchasesRoutes({
  demoMode = false,
  pathPrefix = '/purchases',
}: {
  demoMode?: boolean
  pathPrefix?: string
}) {
  return (
    <PurchasesProvider demoMode={demoMode} pathPrefix={pathPrefix}>
      <Routes>
        <Route index element={<PurchasesListPage />} />
        <Route path="new" element={<PurchaseFormPage />} />
        <Route path=":purchaseId/payments/new" element={<PurchasePaymentPage />} />
        <Route path=":purchaseId" element={<PurchaseDetailsPage />} />
        <Route path="suppliers/*" element={<Suspense fallback={<LoadingScreen label="Loading suppliers" />}><WorkflowRoutes section="suppliers" demoMode={demoMode} pathPrefix={`${pathPrefix}/suppliers`} /></Suspense>} />
        <Route path="*" element={<PurchasesListPage />} />
      </Routes>
    </PurchasesProvider>
  )
}
