import { Route, Routes } from 'react-router-dom'
import { InventoryItemFormPage } from './InventoryItemFormPage'
import { InventoryItemProfilePage } from './InventoryItemProfilePage'
import { InventoryListPage } from './InventoryListPage'
import { InventoryMovementFormPage } from './InventoryMovementFormPage'
import { InventoryProvider } from './InventoryProvider'
import '../livestock/livestock.css'
import './inventory.css'

export function InventoryRoutes({
  demoMode = false,
  pathPrefix = '/inventory',
}: {
  demoMode?: boolean
  pathPrefix?: string
}) {
  return (
    <InventoryProvider demoMode={demoMode} pathPrefix={pathPrefix}>
      <Routes>
        <Route index element={<InventoryListPage />} />
        <Route path="new" element={<InventoryItemFormPage />} />
        <Route path=":itemId/edit" element={<InventoryItemFormPage />} />
        <Route path=":itemId/adjust" element={<InventoryMovementFormPage mode="adjustment" />} />
        <Route path=":itemId/consume" element={<InventoryMovementFormPage mode="consumption" />} />
        <Route path=":itemId" element={<InventoryItemProfilePage />} />
        <Route path="*" element={<InventoryListPage />} />
      </Routes>
    </InventoryProvider>
  )
}
