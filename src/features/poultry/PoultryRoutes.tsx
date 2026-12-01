import { Route, Routes } from 'react-router-dom'
import { PoultryBatchFormPage } from './PoultryBatchFormPage'
import { PoultryBatchProfilePage } from './PoultryBatchProfilePage'
import { PoultryEventFormPage } from './PoultryEventFormPage'
import { PoultryListPage } from './PoultryListPage'
import { PoultryProvider } from './PoultryProvider'
import '../livestock/livestock.css'
import './poultry.css'

export function PoultryRoutes({
  demoMode = false,
  pathPrefix = '/poultry',
}: {
  demoMode?: boolean
  pathPrefix?: string
}) {
  return (
    <PoultryProvider demoMode={demoMode} pathPrefix={pathPrefix}>
      <Routes>
        <Route index element={<PoultryListPage />} />
        <Route path="new" element={<PoultryBatchFormPage />} />
        <Route path=":batchId/edit" element={<PoultryBatchFormPage />} />
        <Route path=":batchId/events/new" element={<PoultryEventFormPage />} />
        <Route path=":batchId" element={<PoultryBatchProfilePage />} />
        <Route path="*" element={<PoultryListPage />} />
      </Routes>
    </PoultryProvider>
  )
}
