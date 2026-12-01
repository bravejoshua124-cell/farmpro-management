import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  demoPoultryActivity,
  demoPoultryBatches,
  demoPoultryEvents,
  demoPoultryHealth,
  demoPoultrySales,
} from './poultryDemoData'
import { deriveCurrentBirdCount } from '../poultryUtils'
import type {
  DemoPoultryStore,
  PoultryBatch,
  PoultryBatchEvent,
  PoultryBatchHistory,
  PoultryBatchInput,
  PoultryEventInput,
} from '../model/poultryTypes'

const DemoPoultryContext = createContext<DemoPoultryStore | null>(null)

export function DemoPoultryProvider({ children }: { children: ReactNode }) {
  const emptyScenario = new URLSearchParams(window.location.search).get('scenario') === 'empty-poultry'
  const [records, setRecords] = useState(() => emptyScenario ? [] : demoPoultryBatches.map((batch) => ({ ...batch })))
  const [events, setEvents] = useState<PoultryBatchEvent[]>(() => demoPoultryEvents.map((event) => ({ ...event })))
  const [sales, setSales] = useState(() => demoPoultrySales.map((sale) => ({ ...sale })))
  const requestResults = useRef(new Map<string, { signature: string; eventId: string }>())
  const saleRequestResults = useRef(new Map<string, { signature: string; saleId: string }>())

  const batches = useMemo<PoultryBatch[]>(() => records.map((batch) => ({
    ...batch,
    currentCount: deriveCurrentBirdCount(
      batch.initialCount,
      events.filter((event) => event.batchId === batch.id).map((event) => event.quantityChange),
      sales.filter((sale) => sale.batchId === batch.id).reduce((sum, sale) => sum + sale.quantity, 0),
    ),
  })), [events, records, sales])

  const canChangeInitialCount = useCallback((batchId: string) => (
    !events.some((event) => event.batchId === batchId)
    && !sales.some((sale) => sale.batchId === batchId)
  ), [events, sales])

  const saveBatch = useCallback((input: PoultryBatchInput, batchId?: string) => {
    const existing = records.find((batch) => batch.id === batchId)
    if (batchId && !existing) throw new Error('This poultry batch could not be found.')
    if (existing && !canChangeInitialCount(existing.id) && input.initialCount !== existing.initialCount) {
      throw new Error('initial_count cannot change after a poultry batch event or sale exists.')
    }

    const now = new Date().toISOString()
    const saved = {
      id: existing?.id ?? `demo-poultry-${window.crypto.randomUUID()}`,
      farmId: existing?.farmId ?? demoPoultryBatches[0].farmId,
      ...input,
      initialCount: existing && !canChangeInitialCount(existing.id) ? existing.initialCount : input.initialCount,
      createdAt: existing?.createdAt ?? now,
    }
    setRecords((current) => existing
      ? current.map((record) => record.id === existing.id ? saved : record)
      : [saved, ...current])
    return {
      ...saved,
      currentCount: deriveCurrentBirdCount(
        saved.initialCount,
        events.filter((event) => event.batchId === saved.id).map((event) => event.quantityChange),
        sales.filter((sale) => sale.batchId === saved.id).reduce((sum, sale) => sum + sale.quantity, 0),
      ),
    }
  }, [canChangeInitialCount, events, records, sales])

  const getHistory = useCallback((batchId: string): PoultryBatchHistory => {
    const batchEvents = events
      .filter((event) => event.batchId === batchId)
      .sort((left, right) => right.eventDate.localeCompare(left.eventDate))
    const batchSales = sales
      .filter((sale) => sale.batchId === batchId)
      .map((sale) => ({
        id: `sale-${sale.id}`,
        type: 'sale' as const,
        date: sale.soldOn,
        title: `${sale.quantity} birds sold`,
        detail: `${sale.reference} · Sale recorded`,
      }))
    const activity = [...(demoPoultryActivity[batchId] ?? []), ...batchSales]
      .sort((left, right) => right.date.localeCompare(left.date))

    return {
      events: batchEvents,
      health: demoPoultryHealth[batchId] ?? [],
      activity,
      hasInitialCountHistory: batchEvents.length > 0 || batchSales.length > 0,
    }
  }, [events, sales])

  const recordEvent = useCallback((
    batchId: string,
    input: PoultryEventInput,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ batchId, ...input })
    const previous = requestResults.current.get(requestId)
    if (previous) {
      if (previous.signature !== signature) {
        throw new Error('This request ID was already used for a different poultry event.')
      }
      return previous.eventId
    }

    const batch = batches.find((entry) => entry.id === batchId)
    if (!batch) throw new Error('This poultry batch could not be found.')
    const validSign = input.eventType === 'death'
      ? input.quantityChange < 0
      : input.eventType === 'addition'
        ? input.quantityChange > 0
        : input.quantityChange !== 0
    if (!validSign || !Number.isSafeInteger(input.quantityChange)) {
      throw new Error('The poultry event has an invalid quantity change.')
    }
    if (input.eventType === 'adjustment' && !input.reason?.trim()) {
      throw new Error('Poultry count adjustments require a reason.')
    }
    if (batch.currentCount + input.quantityChange < 0) {
      throw new Error('The poultry event would make the current bird count negative.')
    }
    if (batch.currentCount + input.quantityChange > 2_147_483_647) {
      throw new Error('The poultry event exceeds the supported bird-count range.')
    }

    const eventId = `demo-poultry-event-${window.crypto.randomUUID()}`
    requestResults.current.set(requestId, { signature, eventId })
    setEvents((current) => [{
      id: eventId,
      batchId,
      ...input,
      reason: input.reason?.trim() || null,
      createdAt: new Date().toISOString(),
    }, ...current])
    return eventId
  }, [batches])

  const recordSale = useCallback((
    batchId: string,
    quantity: number,
    soldOn: string,
    reference: string | null,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ batchId, quantity, soldOn, reference })
    const previous = saleRequestResults.current.get(requestId)
    if (previous) {
      if (previous.signature !== signature) {
        throw new Error('This request ID was already used for a different poultry sale.')
      }
      return previous.saleId
    }

    const batch = batches.find((entry) => entry.id === batchId)
    if (!batch || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > batch.currentCount) {
      throw new Error('The poultry sale quantity exceeds the current bird count.')
    }
    const saleId = `demo-poultry-sale-${window.crypto.randomUUID()}`
    saleRequestResults.current.set(requestId, { signature, saleId })
    setSales((current) => [{
      id: saleId,
      batchId,
      quantity,
      soldOn,
      reference: reference || 'Walk-in sale',
    }, ...current])
    return saleId
  }, [batches])

  const value = useMemo(() => ({
    batches,
    saveBatch,
    canChangeInitialCount,
    getHistory,
    recordEvent,
    recordSale,
  }), [batches, canChangeInitialCount, getHistory, recordEvent, recordSale, saveBatch])

  return <DemoPoultryContext.Provider value={value}>{children}</DemoPoultryContext.Provider>
}

export function useDemoPoultry() {
  return useContext(DemoPoultryContext)
}
