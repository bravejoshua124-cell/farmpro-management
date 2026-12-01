import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import {
  FarmContext,
  type FarmContextValue,
  type FarmStatus,
} from '../../../app/providers/FarmProvider'
import type { FarmSummary } from '../../farms/data/farmsApi'
import { demoFarm } from '../../farms/demo/farmDemoData'
import type { FarmDetails, FarmEditableFields } from '../../farms/model/farmTypes'

interface DemoFarmManagementOperations {
  createFarm: (input: FarmEditableFields) => FarmDetails | null
  updateFarm: (input: FarmEditableFields) => FarmDetails | null
}

const DemoFarmManagementContext = createContext<DemoFarmManagementOperations | null>(null)

/** Provides one local-only fictional farm for the development preview. */
export function DemoFarmProvider({ children }: { children: ReactNode }) {
  const noFarmScenario = new URLSearchParams(window.location.search).get('scenario') === 'no-farm'
  const [farm, setFarm] = useState<FarmDetails | null>(() => noFarmScenario ? null : { ...demoFarm })
  const status: FarmStatus = farm ? 'ready' : 'empty'

  const createFarm = useCallback((input: FarmEditableFields) => {
    if (farm) return null
    const createdFarm: FarmDetails = {
      id: `demo-${window.crypto.randomUUID()}`,
      ...input,
    }
    setFarm(createdFarm)
    return createdFarm
  }, [farm])

  const updateFarm = useCallback((input: FarmEditableFields) => {
    if (!farm) return null
    const updatedFarm = { ...farm, ...input }
    setFarm(updatedFarm)
    return updatedFarm
  }, [farm])

  const acceptSavedFarm = useCallback((savedFarm: FarmSummary) => {
    setFarm(savedFarm)
  }, [])

  const value = useMemo<FarmContextValue>(() => ({
    farm,
    status,
    error: null,
    refresh: () => undefined,
    acceptSavedFarm,
  }), [farm, status, acceptSavedFarm])

  const managementValue = useMemo<DemoFarmManagementOperations>(
    () => ({ createFarm, updateFarm }),
    [createFarm, updateFarm],
  )

  return (
    <DemoFarmManagementContext.Provider value={managementValue}>
      <FarmContext.Provider value={value}>{children}</FarmContext.Provider>
    </DemoFarmManagementContext.Provider>
  )
}

export function useDemoFarmManagement() {
  return useContext(DemoFarmManagementContext)
}
