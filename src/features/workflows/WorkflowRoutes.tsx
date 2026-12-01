import { Navigate, Route, Routes } from 'react-router-dom'
import { WorkflowProvider } from './WorkflowProvider'
import type { WorkflowSection } from './workflowTypes'
import { BreedingDetailsPage, BreedingFormPage, BreedingListPage } from './BreedingPages'
import { ExpenseDetailsPage, ExpenseFormPage, ExpensePaymentPage, ExpensePaymentsPage, FinancePage } from './FinancePages'
import { HealthDetailsPage, HealthFormPage, HealthListPage } from './HealthPages'
import { SupplierFormPage, SuppliersPage, TaskFormPage, TasksPage } from './ManagementPages'
import { ProductionDetailsPage, ProductionFormPage, ProductionListPage } from './ProductionPages'
import { ReportsPage } from './ReportsPage'
import '../livestock/livestock.css'
import '../sales/sales.css'
import './workflow.css'

export function WorkflowRoutes({
  section,
  demoMode = false,
  pathPrefix,
  contactType = 'supplier',
}: {
  section: WorkflowSection
  demoMode?: boolean
  pathPrefix: string
  contactType?: 'customer' | 'supplier'
}) {
  return (
    <WorkflowProvider section={section} demoMode={demoMode} pathPrefix={pathPrefix}>
      <Routes>
        {section === 'production' && <>
          <Route index element={<ProductionListPage />} />
          <Route path="new" element={<ProductionFormPage />} />
          <Route path=":productionId" element={<ProductionDetailsPage />} />
        </>}
        {section === 'health' && <>
          <Route index element={<HealthListPage />} />
          <Route path="new" element={<HealthFormPage />} />
          <Route path=":healthId" element={<HealthDetailsPage />} />
        </>}
        {section === 'breeding' && <>
          <Route index element={<BreedingListPage />} />
          <Route path="new" element={<BreedingFormPage />} />
          <Route path=":breedingId" element={<BreedingDetailsPage />} />
        </>}
        {section === 'tasks' && <>
          <Route index element={<TasksPage />} />
          <Route path="new" element={<TaskFormPage />} />
          <Route path=":taskId/edit" element={<TaskFormPage />} />
        </>}
        {section === 'suppliers' && <>
          <Route index element={<SuppliersPage contactType={contactType} />} />
          <Route path="new" element={<SupplierFormPage contactType={contactType} />} />
          <Route path=":supplierId/edit" element={<SupplierFormPage contactType={contactType} />} />
        </>}
        {section === 'finance' && <>
          <Route index element={<FinancePage />} />
          <Route path="new" element={<ExpenseFormPage />} />
          <Route path="payments" element={<ExpensePaymentsPage />} />
          <Route path=":expenseId/payment" element={<ExpensePaymentPage />} />
          <Route path=":expenseId" element={<ExpenseDetailsPage />} />
        </>}
        {section === 'reports' && <Route index element={<ReportsPage />} />}
        <Route path="*" element={<Navigate to="." replace />} />
      </Routes>
    </WorkflowProvider>
  )
}
