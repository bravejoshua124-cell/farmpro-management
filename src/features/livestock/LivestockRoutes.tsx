import { Route, Routes } from 'react-router-dom'
import { LivestockProvider } from './LivestockProvider'
import { AnimalFormPage } from './AnimalFormPage'
import { AnimalProfilePage } from './AnimalProfilePage'
import { LivestockListPage } from './LivestockListPage'
import './livestock.css'

export function LivestockRoutes({
  demoMode = false,
  pathPrefix = '/livestock',
}: {
  demoMode?: boolean
  pathPrefix?: string
}) {
  return (
    <LivestockProvider demoMode={demoMode} pathPrefix={pathPrefix}>
      <Routes>
        <Route index element={<LivestockListPage />} />
        <Route path="new" element={<AnimalFormPage />} />
        <Route path=":animalId/edit" element={<AnimalFormPage />} />
        <Route path=":animalId" element={<AnimalProfilePage />} />
        <Route path="*" element={<LivestockListPage />} />
      </Routes>
    </LivestockProvider>
  )
}
