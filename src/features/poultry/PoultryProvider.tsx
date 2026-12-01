import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '../../app/providers/AuthProvider'
import { useFarm } from '../../app/providers/FarmProvider'
import {
  canChangeInitialCount as checkInitialCount,
  createPoultryBatch,
  getPoultryBatchHistory,
  getPoultryBatches,
  getPoultryErrorMessage,
  PoultryEventOutcomeError,
  recordPoultryEvent,
  updatePoultryBatch,
} from './data/poultryApi'
import { useDemoPoultry } from './demo/DemoPoultryProvider'
import type {
  PoultryBatch,
  PoultryBatchHistory,
  PoultryBatchInput,
  PoultryBatchRecord,
  PoultryEventInput,
} from './model/poultryTypes'

type PoultryLoadStatus = 'loading' | 'ready' | 'error'

interface PoultryContextValue {
  batches: PoultryBatch[]
  status: PoultryLoadStatus
  error: string | null
  demoMode: boolean
  pathPrefix: string
  refresh: () => void
  saveBatch: (input: PoultryBatchInput, batchId?: string, initialCountEditable?: boolean) => Promise<PoultryBatchRecord>
  canChangeInitialCount: (batchId: string) => Promise<boolean>
  getHistory: (batchId: string) => Promise<PoultryBatchHistory>
  recordEvent: (batchId: string, input: PoultryEventInput, requestId: string) => Promise<string>
}

const PoultryContext = createContext<PoultryContextValue | null>(null)

export function PoultryProvider({
  children,
  demoMode = false,
  pathPrefix = '/poultry',
}: {
  children: ReactNode
  demoMode?: boolean
  pathPrefix?: string
}) {
  const { client } = useAuth()
  const { farm } = useFarm()
  const demo = useDemoPoultry()
  const [batches, setBatches] = useState<PoultryBatch[]>([])
  const [status, setStatus] = useState<PoultryLoadStatus>(demoMode ? 'ready' : 'loading')
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (demoMode) {
      setStatus('ready')
      setError(null)
      return
    }

    if (!client || !farm) {
      setStatus('error')
      setError('Your farm connection is unavailable. Return to the dashboard and try again.')
      return
    }

    let active = true
    setStatus('loading')
    setError(null)
    void getPoultryBatches(client, farm.id)
      .then((records) => {
        if (!active) return
        setBatches(records)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(getPoultryErrorMessage(cause))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [client, demoMode, farm, refreshKey])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const saveBatch = useCallback(async (
    input: PoultryBatchInput,
    batchId?: string,
    initialCountEditable = true,
  ) => {
    if (demoMode) {
      if (!demo) throw new Error('The local poultry preview is unavailable.')
      return demo.saveBatch(input, batchId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')

    if (batchId) {
      const current = batches.find((batch) => batch.id === batchId)
      if (!current) throw new Error('This poultry batch could not be found. Refresh the list and retry.')
      await updatePoultryBatch(client, farm.id, batchId, input, initialCountEditable)
      const records = await getPoultryBatches(client, farm.id)
      const updated = records.find((batch) => batch.id === batchId)
      if (!updated) throw new Error('The saved batch could not be found in the calculated poultry records.')
      setBatches(records)
      return updated
    }

    const saved = await createPoultryBatch(client, farm.id, input)
    setStatus('loading')
    refresh()
    return saved
  }, [batches, client, demo, demoMode, farm, refresh])

  const verifyInitialCountEditable = useCallback(async (batchId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local poultry preview is unavailable.')
      return demo.canChangeInitialCount(batchId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return checkInitialCount(client, farm.id, batchId)
  }, [client, demo, demoMode, farm])

  const loadHistory = useCallback(async (batchId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local poultry preview is unavailable.')
      return demo.getHistory(batchId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return getPoultryBatchHistory(client, farm.id, batchId)
  }, [client, demo, demoMode, farm])

  const saveEvent = useCallback(async (
    batchId: string,
    input: PoultryEventInput,
    requestId: string,
  ) => {
    if (demoMode) {
      if (!demo) throw new Error('The local poultry preview is unavailable.')
      return demo.recordEvent(batchId, input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')

    const eventId = await recordPoultryEvent(client, farm.id, batchId, requestId, input)
    try {
      setBatches(await getPoultryBatches(client, farm.id))
    } catch (cause) {
      throw new PoultryEventOutcomeError(
        `The event was recorded, but the current count could not be refreshed. Retry safely with the same request. ${getPoultryErrorMessage(cause)}`,
        true,
      )
    }
    return eventId
  }, [client, demo, demoMode, farm])

  const value = useMemo<PoultryContextValue>(() => ({
    batches: demoMode ? demo?.batches ?? [] : batches,
    status: demoMode ? 'ready' : status,
    error,
    demoMode,
    pathPrefix,
    refresh,
    saveBatch,
    canChangeInitialCount: verifyInitialCountEditable,
    getHistory: loadHistory,
    recordEvent: saveEvent,
  }), [
    batches,
    demo?.batches,
    demoMode,
    error,
    loadHistory,
    pathPrefix,
    refresh,
    saveBatch,
    saveEvent,
    status,
    verifyInitialCountEditable,
  ])

  return <PoultryContext.Provider value={value}>{children}</PoultryContext.Provider>
}

export function usePoultry() {
  const context = useContext(PoultryContext)
  if (!context) throw new Error('usePoultry must be used inside PoultryProvider')
  return context
}
