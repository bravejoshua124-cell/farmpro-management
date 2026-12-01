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
import { useDemoWorkflows } from './demo/DemoWorkflowsProvider'
import {
  createBreedingEvent,
  createTask,
  deleteTask,
  getWorkflowData,
  recordExpense,
  recordExpensePayment,
  recordHealthEvent,
  recordProduction,
  saveCounterparty,
  setTaskStatus,
  updateTask,
} from './workflowApi'
import type {
  BreedingEventInput,
  CounterpartyInput,
  DemoWorkflowStore,
  ExpenseInput,
  ExpensePaymentInput,
  FarmTaskInput,
  HealthEventInput,
  ProductionInput,
  WorkflowData,
  WorkflowSection,
} from './workflowTypes'
import { emptyWorkflowData } from './workflowTypes'

type WorkflowLoadStatus = 'loading' | 'ready' | 'error'

interface WorkflowContextValue {
  data: WorkflowData
  status: WorkflowLoadStatus
  error: string | null
  demoMode: boolean
  pathPrefix: string
  refresh: () => void
  saveProduction: (input: ProductionInput, requestId: string) => Promise<string>
  saveHealthEvent: (input: HealthEventInput, requestId: string) => Promise<string>
  saveBreedingEvent: (input: BreedingEventInput) => Promise<string>
  saveTask: (input: FarmTaskInput, taskId?: string) => Promise<string>
  setTaskStatus: (taskId: string, status: 'open' | 'done') => Promise<void>
  deleteTask: (taskId: string) => Promise<void>
  saveCounterparty: (input: CounterpartyInput, counterpartyId?: string) => Promise<string>
  saveExpense: (input: ExpenseInput, requestId: string) => Promise<string>
  recordExpensePayment: (expenseId: string, input: ExpensePaymentInput, requestId: string) => Promise<string>
}

const WorkflowContext = createContext<WorkflowContextValue | null>(null)

function operationMessage(cause: unknown) {
  if (cause instanceof Error) return cause.message
  if (typeof cause === 'object' && cause !== null && 'message' in cause && typeof cause.message === 'string') {
    return cause.message
  }
  return 'The operation could not be completed. Check the details and try again.'
}

export function WorkflowProvider({
  children,
  section,
  demoMode = false,
  pathPrefix,
}: {
  children: ReactNode
  section: WorkflowSection
  demoMode?: boolean
  pathPrefix: string
}) {
  const { client } = useAuth()
  const { farm } = useFarm()
  const demo = useDemoWorkflows()
  const [data, setData] = useState<WorkflowData>(emptyWorkflowData)
  const [status, setStatus] = useState<WorkflowLoadStatus>(demoMode ? 'ready' : 'loading')
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (demoMode) {
      if (!demo) {
        setStatus('error')
        setError('The local workflow preview is unavailable. Return to the demo dashboard and retry.')
      } else {
        setStatus('ready')
        setError(null)
      }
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
    void getWorkflowData(client, farm.id, section).then((nextData) => {
      if (!active) return
      setData(nextData)
      setStatus('ready')
    }).catch(() => {
      if (!active) return
      setError('Farm workflow data could not be loaded. Check your connection and try again.')
      setStatus('error')
    })
    return () => {
      active = false
    }
  }, [client, demo, demoMode, farm, refreshKey, section])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const requireClientFarm = useCallback(() => {
    if (!client || !farm) throw new Error('Your farm connection is unavailable. Sign in again and retry.')
    return { client, farmId: farm.id }
  }, [client, farm])

  const saveProduction = useCallback(async (input: ProductionInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.saveProduction(input, requestId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = await recordProduction(activeClient, farmId, requestId, input)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const saveHealth = useCallback(async (input: HealthEventInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.saveHealthEvent(input, requestId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = await recordHealthEvent(activeClient, farmId, requestId, input)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const saveBreeding = useCallback(async (input: BreedingEventInput) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.saveBreedingEvent(input)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = await createBreedingEvent(activeClient, farmId, input)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const saveTask = useCallback(async (input: FarmTaskInput, taskId?: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.saveTask(input, taskId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = taskId
      ? await updateTask(activeClient, farmId, taskId, input).then(() => taskId)
      : await createTask(activeClient, farmId, input)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const changeTaskStatus = useCallback(async (taskId: string, nextStatus: 'open' | 'done') => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.setTaskStatus(taskId, nextStatus)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    await setTaskStatus(activeClient, farmId, taskId, nextStatus)
    refresh()
  }, [demo, demoMode, refresh, requireClientFarm])

  const removeTask = useCallback(async (taskId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.deleteTask(taskId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    await deleteTask(activeClient, farmId, taskId)
    refresh()
  }, [demo, demoMode, refresh, requireClientFarm])

  const saveContact = useCallback(async (input: CounterpartyInput, counterpartyId?: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.saveCounterparty(input, counterpartyId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = await saveCounterparty(activeClient, farmId, input, counterpartyId)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const saveExpense = useCallback(async (input: ExpenseInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.saveExpense(input, requestId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = await recordExpense(activeClient, farmId, requestId, input)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const savePayment = useCallback(async (expenseId: string, input: ExpensePaymentInput, requestId: string) => {
    if (demoMode) {
      if (!demo) throw new Error('The local workflow preview is unavailable.')
      return demo.recordExpensePayment(expenseId, input, requestId)
    }
    const { client: activeClient, farmId } = requireClientFarm()
    const id = await recordExpensePayment(activeClient, farmId, expenseId, requestId, input)
    refresh()
    return id
  }, [demo, demoMode, refresh, requireClientFarm])

  const selectedData = demoMode ? demo?.data ?? emptyWorkflowData : data
  const value = useMemo<WorkflowContextValue>(() => ({
    data: selectedData,
    status: demoMode ? demo ? 'ready' : 'error' : status,
    error: demoMode && !demo ? 'The local workflow preview is unavailable.' : error,
    demoMode,
    pathPrefix,
    refresh,
    saveProduction,
    saveHealthEvent: saveHealth,
    saveBreedingEvent: saveBreeding,
    saveTask,
    setTaskStatus: changeTaskStatus,
    deleteTask: removeTask,
    saveCounterparty: saveContact,
    saveExpense,
    recordExpensePayment: savePayment,
  }), [
    changeTaskStatus,
    demo,
    demoMode,
    error,
    pathPrefix,
    refresh,
    removeTask,
    saveContact,
    saveExpense,
    saveHealth,
    savePayment,
    saveProduction,
    saveBreeding,
    saveTask,
    selectedData,
    status,
  ])
  return <WorkflowContext.Provider value={value}>{children}</WorkflowContext.Provider>
}

export function useWorkflows() {
  const context = useContext(WorkflowContext)
  if (!context) throw new Error('useWorkflows must be used inside WorkflowProvider')
  return context
}

export function getWorkflowErrorMessage(cause: unknown) {
  const message = operationMessage(cause)
  if (/not owned|permission|row-level security|42501/i.test(message)) {
    return 'FarmPro could not verify permission to update this record. Refresh and try again.'
  }
  if (/insufficient medicine stock|medicine quantity exceeds|stock negative/i.test(message)) {
    return 'The available stock changed. Refresh the item balance and retry the operation.'
  }
  return 'The operation could not be completed. Check the details and try again.'
}

export type WorkflowSectionStore = DemoWorkflowStore
