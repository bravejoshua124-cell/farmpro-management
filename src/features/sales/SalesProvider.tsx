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
import { useDemoSales } from './demo/DemoSalesProvider'
import {
  createSale as createSaleRequest,
  getSaleDetails,
  getSalesErrorMessage,
  getSalesOverview,
  recordSalePayment,
} from './data/salesApi'
import type {
  PaymentInput,
  SaleDetails,
  SaleInput,
  SaleRecord,
  SalesOptions,
} from './model/salesTypes'

type SalesLoadStatus = 'loading' | 'ready' | 'error'

interface SalesContextValue {
  sales: SaleRecord[]
  options: SalesOptions
  status: SalesLoadStatus
  error: string | null
  demoMode: boolean
  pathPrefix: string
  refresh: () => void
  getDetails: (saleId: string) => Promise<SaleDetails>
  createSale: (input: SaleInput, requestId: string) => Promise<string>
  recordPayment: (saleId: string, input: PaymentInput, requestId: string) => Promise<string>
}

const emptyOptions: SalesOptions = { customers: [], products: [], animals: [], batches: [] }
const SalesContext = createContext<SalesContextValue | null>(null)

export function SalesProvider({
  children,
  demoMode = false,
  pathPrefix = '/sales',
}: {
  children: ReactNode
  demoMode?: boolean
  pathPrefix?: string
}) {
  const { client } = useAuth()
  const { farm } = useFarm()
  const demo = useDemoSales()
  const [sales, setSales] = useState<SaleRecord[]>([])
  const [options, setOptions] = useState<SalesOptions>(emptyOptions)
  const [status, setStatus] = useState<SalesLoadStatus>(demoMode ? 'ready' : 'loading')
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (demoMode) {
      if (!demo) {
        setStatus('error')
        setError('The local sales preview is unavailable. Return to the demo dashboard and retry.')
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
    void getSalesOverview(client, farm.id)
      .then((result) => {
        if (!active) return
        setSales(result.sales)
        setOptions(result.options)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(getSalesErrorMessage(cause))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [client, demo, demoMode, farm, refreshKey])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const loadDetails = useCallback(async (saleId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local sales preview is unavailable.')
      return demo.getDetails(saleId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Refresh and retry.')
    return getSaleDetails(client, farm.id, saleId)
  }, [client, demo, demoMode, farm])

  const saveSale = useCallback(async (input: SaleInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local sales preview is unavailable.')
      return demo.createSale(input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    const saleId = await createSaleRequest(client, farm.id, requestId, input)
    refresh()
    return saleId
  }, [client, demo, demoMode, farm, refresh])

  const savePayment = useCallback(async (saleId: string, input: PaymentInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local sales preview is unavailable.')
      return demo.recordPayment(saleId, input, requestId)
    }
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    const paymentId = await recordSalePayment(client, farm.id, saleId, requestId, input)
    refresh()
    return paymentId
  }, [client, demo, demoMode, farm, refresh])

  const value = useMemo<SalesContextValue>(() => ({
    sales: demoMode ? demo?.sales ?? [] : sales,
    options: demoMode ? demo?.options ?? emptyOptions : options,
    status: demoMode ? demo ? 'ready' : 'error' : status,
    error: demoMode && !demo ? 'The local sales preview is unavailable.' : error,
    demoMode,
    pathPrefix,
    refresh,
    getDetails: loadDetails,
    createSale: saveSale,
    recordPayment: savePayment,
  }), [demo, demoMode, error, loadDetails, options, pathPrefix, refresh, sales, savePayment, saveSale, status])

  return <SalesContext.Provider value={value}>{children}</SalesContext.Provider>
}

export function useSales() {
  const context = useContext(SalesContext)
  if (!context) throw new Error('useSales must be used inside SalesProvider')
  return context
}
