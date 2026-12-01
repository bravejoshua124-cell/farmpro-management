import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from './AuthProvider'
import { getFarm, type FarmSummary } from '../../features/farms/data/farmsApi'

export type FarmStatus = 'loading' | 'empty' | 'ready' | 'error'

export interface FarmContextValue {
  farm: FarmSummary | null
  status: FarmStatus
  error: string | null
  refresh: () => void
  acceptSavedFarm: (farm: FarmSummary) => void
}

export const FarmContext = createContext<FarmContextValue | null>(null)

export function FarmProvider({ children }: { children: ReactNode }) {
  const { client, user } = useAuth()
  const userId = user?.id
  const [farm, setFarm] = useState<FarmSummary | null>(null)
  const [status, setStatus] = useState<FarmStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true

    if (!client || !userId) {
      setFarm(null)
      setStatus('empty')
      setError(null)
      return () => {
        active = false
      }
    }

    setStatus('loading')
    setError(null)
    void getFarm(client)
      .then((nextFarm) => {
        if (!active) return
        setFarm(nextFarm)
        setStatus(nextFarm ? 'ready' : 'empty')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'Farm records could not be loaded.')
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [client, userId, refreshKey])

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1)
  }, [])

  const acceptSavedFarm = useCallback((savedFarm: FarmSummary) => {
    setFarm(savedFarm)
    setStatus('ready')
    setError(null)
  }, [])

  const value = useMemo<FarmContextValue>(
    () => ({ farm, status, error, refresh, acceptSavedFarm }),
    [farm, status, error, refresh, acceptSavedFarm],
  )

  return <FarmContext.Provider value={value}>{children}</FarmContext.Provider>
}

export function useFarm() {
  const context = useContext(FarmContext)
  if (!context) throw new Error('useFarm must be used inside FarmProvider')
  return context
}
