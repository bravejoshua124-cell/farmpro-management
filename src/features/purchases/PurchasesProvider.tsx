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
import { useDemoPurchases } from './demo/DemoPurchasesProvider'
import {
  createPurchase as createPurchaseRequest,
  getPurchaseDetails,
  getPurchasesErrorMessage,
  getPurchasesOverview,
  recordPurchasePayment,
} from './data/purchasesApi'
import type {
  PurchaseDetails,
  PurchaseInput,
  PurchasePaymentInput,
  PurchaseRecord,
  PurchasesOptions,
} from './model/purchaseTypes'

type PurchasesLoadStatus = 'loading' | 'ready' | 'error'

interface PurchasesContextValue {
  purchases: PurchaseRecord[]
  options: PurchasesOptions
  status: PurchasesLoadStatus
  error: string | null
  demoMode: boolean
  pathPrefix: string
  refresh: () => void
  getDetails: (purchaseId: string) => Promise<PurchaseDetails>
  createPurchase: (input: PurchaseInput, requestId: string) => Promise<string>
  recordPayment: (
    purchaseId: string,
    input: PurchasePaymentInput,
    requestId: string,
  ) => Promise<string>
}

const emptyOptions: PurchasesOptions = { suppliers: [], items: [] }
const PurchasesContext = createContext<PurchasesContextValue | null>(null)

export function PurchasesProvider({
  children,
  demoMode = false,
  pathPrefix = '/purchases',
}: {
  children: ReactNode
  demoMode?: boolean
  pathPrefix?: string
}) {
  const { client } = useAuth()
  const { farm } = useFarm()
  const demo = useDemoPurchases()
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([])
  const [options, setOptions] = useState<PurchasesOptions>(emptyOptions)
  const [status, setStatus] = useState<PurchasesLoadStatus>(demoMode ? 'ready' : 'loading')
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (demoMode) {
      if (!demo) {
        setStatus('error')
        setError('The local purchases preview is unavailable. Return to the demo dashboard and retry.')
        return
      }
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
    void getPurchasesOverview(client, farm.id)
      .then((result) => {
        if (!active) return
        setPurchases(result.purchases)
        setOptions(result.options)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(getPurchasesErrorMessage(cause))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [client, demo, demoMode, farm, refreshKey])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const loadDetails = useCallback(async (purchaseId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local purchases preview is unavailable.')
      return demo.getDetails(purchaseId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return getPurchaseDetails(client, farm.id, purchaseId)
  }, [client, demo, demoMode, farm])

  const savePurchase = useCallback(async (input: PurchaseInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local purchases preview is unavailable.')
      return demo.createPurchase(input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    const purchaseId = await createPurchaseRequest(client, farm.id, requestId, input)
    refresh()
    return purchaseId
  }, [client, demo, demoMode, farm, refresh])

  const savePayment = useCallback(async (
    purchaseId: string,
    input: PurchasePaymentInput,
    requestId: string,
  ) => {
    if (demoMode) {
      if (!demo) throw new Error('The local purchases preview is unavailable.')
      return demo.recordPayment(purchaseId, input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    const paymentId = await recordPurchasePayment(client, farm.id, purchaseId, requestId, input)
    refresh()
    return paymentId
  }, [client, demo, demoMode, farm, refresh])

  const value = useMemo<PurchasesContextValue>(() => ({
    purchases: demoMode ? demo?.purchases ?? [] : purchases,
    options: demoMode ? demo?.options ?? emptyOptions : options,
    status: demoMode ? demo ? 'ready' : 'error' : status,
    error: demoMode && !demo ? 'The local purchases preview is unavailable.' : error,
    demoMode,
    pathPrefix,
    refresh,
    getDetails: loadDetails,
    createPurchase: savePurchase,
    recordPayment: savePayment,
  }), [
    demo,
    demoMode,
    error,
    loadDetails,
    options,
    pathPrefix,
    purchases,
    refresh,
    savePayment,
    savePurchase,
    status,
  ])

  return <PurchasesContext.Provider value={value}>{children}</PurchasesContext.Provider>
}

export function usePurchases() {
  const context = useContext(PurchasesContext)
  if (!context) throw new Error('usePurchases must be used inside PurchasesProvider')
  return context
}
