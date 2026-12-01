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
import { useDemoLivestock } from '../livestock/demo/DemoLivestockProvider'
import { useDemoPoultry } from '../poultry/demo/DemoPoultryProvider'
import {
  canChangeInventoryClassification,
  createInventoryItem,
  getInventoryConsumptionSources,
  getInventoryErrorMessage,
  getInventoryItemHistory,
  getInventoryItems,
  InventoryOperationOutcomeError,
  recordInventoryAdjustment,
  recordInventoryConsumption,
  retireInventoryItem,
  updateInventoryItem,
} from './data/inventoryApi'
import { getInventoryStockStatus } from './inventoryUtils'
import { useDemoInventory } from './demo/DemoInventoryProvider'
import type {
  InventoryAdjustmentInput,
  InventoryConsumptionInput,
  InventoryConsumptionSources,
  InventoryItem,
  InventoryItemHistory,
  InventoryItemInput,
  InventoryItemRecord,
} from './model/inventoryTypes'

type InventoryLoadStatus = 'loading' | 'ready' | 'error'

interface InventoryContextValue {
  items: InventoryItem[]
  status: InventoryLoadStatus
  error: string | null
  demoMode: boolean
  pathPrefix: string
  refresh: () => void
  saveItem: (input: InventoryItemInput, itemId?: string) => Promise<InventoryItem>
  retireItem: (itemId: string) => Promise<void>
  canChangeClassification: (itemId: string) => Promise<boolean>
  getHistory: (itemId: string) => Promise<InventoryItemHistory>
  getConsumptionSources: () => Promise<InventoryConsumptionSources>
  recordAdjustment: (
    itemId: string,
    input: InventoryAdjustmentInput,
    requestId: string,
  ) => Promise<string>
  recordConsumption: (
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => Promise<string>
}

const InventoryContext = createContext<InventoryContextValue | null>(null)

export function InventoryProvider({
  children,
  demoMode = false,
  pathPrefix = '/inventory',
}: {
  children: ReactNode
  demoMode?: boolean
  pathPrefix?: string
}) {
  const { client } = useAuth()
  const { farm } = useFarm()
  const demo = useDemoInventory()
  const demoLivestock = useDemoLivestock()
  const demoPoultry = useDemoPoultry()
  const [items, setItems] = useState<InventoryItem[]>([])
  const [status, setStatus] = useState<InventoryLoadStatus>(demoMode ? 'ready' : 'loading')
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
    void getInventoryItems(client, farm.id)
      .then((records) => {
        if (!active) return
        setItems(records)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(getInventoryErrorMessage(cause))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [client, demoMode, farm, refreshKey])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const saveItem = useCallback(async (input: InventoryItemInput, itemId?: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local inventory preview is unavailable.')
      return demo.saveItem(input, itemId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')

    const current = itemId ? items.find((item) => item.id === itemId) : undefined
    if (itemId && !current) throw new Error('This inventory item could not be found. Refresh the list and retry.')
    const saved: InventoryItemRecord = current
      ? await updateInventoryItem(client, farm.id, current.id, current, input)
      : await createInventoryItem(client, farm.id, input)

    const item: InventoryItem = {
      ...saved,
      quantityOnHand: current?.quantityOnHand ?? 0,
      stockStatus: 'in-stock',
    }
    item.stockStatus = getInventoryStockStatus(item)
    setItems((currentItems) => current
      ? currentItems.map((record) => record.id === item.id ? item : record)
      : [item, ...currentItems])
    return item
  }, [client, demo, demoMode, farm, items])

  const retire = useCallback(async (itemId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local inventory preview is unavailable.')
      demo.retireItem(itemId)
      return
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    await retireInventoryItem(client, farm.id, itemId)
    setItems((currentItems) => currentItems.map((item) => {
      if (item.id !== itemId) return item
      const retired = { ...item, isActive: false }
      return { ...retired, stockStatus: getInventoryStockStatus(retired) }
    }))
  }, [client, demo, demoMode, farm])

  const verifyClassificationEditable = useCallback(async (itemId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local inventory preview is unavailable.')
      return demo.canChangeClassification(itemId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return canChangeInventoryClassification(client, farm.id, itemId)
  }, [client, demo, demoMode, farm])

  const loadHistory = useCallback(async (itemId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local inventory preview is unavailable.')
      return demo.getHistory(itemId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return getInventoryItemHistory(client, farm.id, itemId)
  }, [client, demo, demoMode, farm])

  const loadConsumptionSources = useCallback(async (): Promise<InventoryConsumptionSources> => {
    if (demoMode) {
      return {
        animals: (demoLivestock?.animals ?? []).map((animal) => ({
          id: animal.id,
          label: animal.name || animal.tagCode || animal.species,
        })),
        batches: (demoPoultry?.batches ?? []).map((batch) => ({
          id: batch.id,
          label: batch.batchName || batch.species,
        })),
      }
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return getInventoryConsumptionSources(client, farm.id)
  }, [client, demoMode, demoLivestock?.animals, demoPoultry?.batches, farm])

  const reloadAfterMovement = useCallback(async () => {
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    try {
      const refreshed = await getInventoryItems(client, farm.id)
      setItems(refreshed)
      setStatus('ready')
      setError(null)
    } catch (cause) {
      refresh()
      throw new InventoryOperationOutcomeError(
        `The stock movement was recorded, but its latest balance could not be refreshed. Retry the same request safely. ${getInventoryErrorMessage(cause)}`,
        false,
        true,
      )
    }
  }, [client, farm, refresh])

  const saveAdjustment = useCallback(async (
    itemId: string,
    input: InventoryAdjustmentInput,
    requestId: string,
  ) => {
    if (demoMode) {
      if (!demo) throw new Error('The local inventory preview is unavailable.')
      return demo.recordAdjustment(itemId, input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    const item = items.find((entry) => entry.id === itemId)
    if (!item) throw new Error('This inventory item could not be found. Refresh and retry.')
    if (!item.isActive) throw new Error('This item is retired and cannot be used for new stock movements.')
    const movementId = await recordInventoryAdjustment(client, farm.id, itemId, requestId, input)
    await reloadAfterMovement()
    return movementId
  }, [client, demo, demoMode, farm, items, reloadAfterMovement])

  const saveConsumption = useCallback(async (
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => {
    if (demoMode) {
      if (!demo) throw new Error('The local inventory preview is unavailable.')
      return demo.recordConsumption(itemId, input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    const item = items.find((entry) => entry.id === itemId)
    if (!item) throw new Error('This inventory item could not be found. Refresh and retry.')
    if (!item.isActive) throw new Error('This item is retired and cannot be used for new stock movements.')
    if (item.category === 'medicine') {
      throw new Error('Medicine use must be recorded with a treatment or vaccination.')
    }
    const movementId = await recordInventoryConsumption(client, farm.id, itemId, requestId, input)
    await reloadAfterMovement()
    return movementId
  }, [client, demo, demoMode, farm, items, reloadAfterMovement])

  const value = useMemo<InventoryContextValue>(() => ({
    items: demoMode ? demo?.items ?? [] : items,
    status: demoMode ? 'ready' : status,
    error,
    demoMode,
    pathPrefix,
    refresh,
    saveItem,
    retireItem: retire,
    canChangeClassification: verifyClassificationEditable,
    getHistory: loadHistory,
    getConsumptionSources: loadConsumptionSources,
    recordAdjustment: saveAdjustment,
    recordConsumption: saveConsumption,
  }), [
    demo?.items,
    demoMode,
    error,
    items,
    loadConsumptionSources,
    loadHistory,
    pathPrefix,
    refresh,
    retire,
    saveAdjustment,
    saveConsumption,
    saveItem,
    status,
    verifyClassificationEditable,
  ])

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
}

export function useInventory() {
  const context = useContext(InventoryContext)
  if (!context) throw new Error('useInventory must be used inside InventoryProvider')
  return context
}
