import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  calculateStockBalance,
  getInventoryStockStatus,
  projectStockBalance,
  sortInventoryMovements,
} from '../inventoryUtils'
import { demoInventoryItems, demoInventoryMovements } from './inventoryDemoData'
import type {
  DemoInventoryStore,
  InventoryAdjustmentInput,
  InventoryConsumptionInput,
  InventoryItem,
  InventoryItemHistory,
  InventoryItemInput,
  InventoryItemRecord,
  InventoryMovement,
} from '../model/inventoryTypes'

const DemoInventoryContext = createContext<DemoInventoryStore | null>(null)
const maximumQuantity = 999_999_999.999

function isValidQuantity(value: number, allowNegative = false) {
  return Number.isFinite(value)
    && Math.abs(value) <= maximumQuantity
    && (allowNegative || value >= 0)
    && Math.abs(value * 1000 - Math.round(value * 1000)) < 0.0001
}

function requestResult(
  results: Map<string, { signature: string; movementId: string }>,
  operation: string,
  requestId: string,
  signature: string,
) {
  const key = `${operation}:${requestId}`
  const previous = results.get(key)
  if (!previous) return null
  if (previous.signature !== signature) {
    throw new Error('This request ID was already used for a different inventory operation.')
  }
  return previous.movementId
}

function recordOperation(
  results: Map<string, { signature: string; movementId: string }>,
  operation: string,
  requestId: string,
  signature: string,
  movementId: string,
) {
  results.set(`${operation}:${requestId}`, { signature, movementId })
}

export function DemoInventoryProvider({ children }: { children: ReactNode }) {
  const emptyScenario = new URLSearchParams(window.location.search).get('scenario') === 'empty-inventory'
  const [records, setRecords] = useState<InventoryItemRecord[]>(() => (
    emptyScenario ? [] : demoInventoryItems.map((item) => ({ ...item }))
  ))
  const [movements, setMovements] = useState<InventoryMovement[]>(() => (
    emptyScenario ? [] : demoInventoryMovements.map((movement) => ({ ...movement }))
  ))
  const requestResults = useRef(new Map<string, { signature: string; movementId: string }>())

  const items = useMemo<InventoryItem[]>(() => records.map((record) => {
    const quantityOnHand = calculateStockBalance(movements.filter((movement) => movement.itemId === record.id))
    const item: InventoryItem = {
      ...record,
      quantityOnHand,
      stockStatus: 'in-stock',
    }
    return { ...item, stockStatus: getInventoryStockStatus(item) }
  }), [movements, records])

  const canChangeClassification = useCallback((itemId: string) => {
    if (!records.some((item) => item.id === itemId)) throw new Error('This inventory item could not be found.')
    return !movements.some((movement) => movement.itemId === itemId)
  }, [movements, records])

  const saveItem = useCallback((input: InventoryItemInput, itemId?: string) => {
    const current = records.find((item) => item.id === itemId)
    if (itemId && !current) throw new Error('This inventory item could not be found.')
    if (records.some((item) => item.id !== itemId && item.name.toLocaleLowerCase() === input.name.toLocaleLowerCase())) {
      throw new Error('An inventory item with this name already exists. Choose a different name.')
    }
    if (current && !canChangeClassification(current.id)
      && (current.category !== input.category || current.unit !== input.unit)) {
      throw new Error('The category and base unit cannot change because transaction or health history exists.')
    }

    const now = new Date().toISOString()
    const saved: InventoryItemRecord = {
      id: current?.id ?? `demo-inventory-${window.crypto.randomUUID()}`,
      farmId: current?.farmId ?? demoInventoryItems[0].farmId,
      ...input,
      isActive: current?.isActive ?? true,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    }
    setRecords((currentRecords) => current
      ? currentRecords.map((record) => record.id === current.id ? saved : record)
      : [saved, ...currentRecords])
    const quantityOnHand = calculateStockBalance(movements.filter((movement) => movement.itemId === saved.id))
    const item: InventoryItem = { ...saved, quantityOnHand, stockStatus: 'in-stock' }
    return { ...item, stockStatus: getInventoryStockStatus(item) }
  }, [canChangeClassification, movements, records])

  const retireItem = useCallback((itemId: string) => {
    const current = items.find((item) => item.id === itemId)
    if (!current) throw new Error('This inventory item could not be found.')
    if (current.quantityOnHand !== 0) {
      throw new Error('This item can only be retired after its current stock reaches zero.')
    }
    if (!current.isActive) return
    setRecords((currentRecords) => currentRecords.map((record) => (
      record.id === itemId
        ? { ...record, isActive: false, updatedAt: new Date().toISOString() }
        : record
    )))
  }, [items])

  const getHistory = useCallback((itemId: string): InventoryItemHistory => {
    if (!records.some((item) => item.id === itemId)) throw new Error('This inventory item could not be found.')
    const itemMovements = sortInventoryMovements(
      movements.filter((movement) => movement.itemId === itemId),
    )
    return { movements: itemMovements, hasHistory: itemMovements.length > 0 }
  }, [movements, records])

  const recordAdjustment = useCallback((
    itemId: string,
    input: InventoryAdjustmentInput,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ itemId, ...input })
    const replay = requestResult(requestResults.current, 'adjustment', requestId, signature)
    if (replay) return replay

    const item = items.find((entry) => entry.id === itemId)
    if (!item) throw new Error('This inventory item could not be found.')
    if (!item.isActive) throw new Error('This item is retired and cannot be used for new stock movements.')
    if (!isValidQuantity(input.quantityChange, true) || input.quantityChange === 0 || !input.reason.trim()) {
      throw new Error('Enter a non-zero quantity change and a reason for this stock adjustment.')
    }
    if (input.reversesAdjustmentId) {
      const original = movements.find((movement) => movement.id === input.reversesAdjustmentId)
      const alreadyReversed = movements.some((movement) => movement.reversesAdjustmentId === input.reversesAdjustmentId)
      if (
        !original
        || original.itemId !== itemId
        || original.type !== 'adjustment'
        || original.quantityDelta !== -input.quantityChange
        || alreadyReversed
      ) {
        throw new Error('This adjustment cannot be reversed again. Refresh the item history and try again.')
      }
    }
    const currentBalance = calculateStockBalance(movements.filter((movement) => movement.itemId === itemId))
    if (projectStockBalance(currentBalance, input.quantityChange) < 0) {
      throw new Error('This adjustment cannot reduce stock below zero.')
    }

    const movementId = `demo-inventory-adjustment-${window.crypto.randomUUID()}`
    const movement: InventoryMovement = {
      id: movementId,
      itemId,
      type: 'adjustment',
      date: input.adjustedOn,
      quantityDelta: input.quantityChange,
      sourceLabel: input.reversesAdjustmentId ? 'Adjustment reversal' : 'Stock adjustment',
      details: input.reason.trim(),
      createdAt: new Date().toISOString(),
      reversesAdjustmentId: input.reversesAdjustmentId,
    }
    recordOperation(requestResults.current, 'adjustment', requestId, signature, movementId)
    setMovements((currentMovements) => [movement, ...currentMovements])
    return movementId
  }, [items, movements])

  const recordConsumption = useCallback((
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ itemId, ...input })
    const replay = requestResult(requestResults.current, 'consumption', requestId, signature)
    if (replay) return replay

    const item = items.find((entry) => entry.id === itemId)
    if (!item) throw new Error('This inventory item could not be found.')
    if (!item.isActive) throw new Error('This item is retired and cannot be used for new stock movements.')
    if (item.category === 'medicine') {
      throw new Error('Medicine use must be recorded with a treatment or vaccination.')
    }
    if (!isValidQuantity(input.quantity) || input.quantity <= 0) {
      throw new Error('Enter a positive quantity with no more than three decimal places.')
    }
    if (input.animalId && input.batchId) throw new Error('Choose an animal or a poultry batch, not both.')
    if (projectStockBalance(item.quantityOnHand, -input.quantity) < 0) {
      throw new Error('The quantity exceeds available stock.')
    }

    const movementId = `demo-inventory-consumption-${window.crypto.randomUUID()}`
    const sourceLabel = input.animalId
      ? 'Stock use · Animal-linked use'
      : input.batchId
        ? 'Stock use · Poultry batch-linked use'
        : 'Stock use'
    const movement: InventoryMovement = {
      id: movementId,
      itemId,
      type: 'consumption',
      date: input.consumedOn,
      quantityDelta: -input.quantity,
      sourceLabel,
      details: input.notes,
      createdAt: new Date().toISOString(),
      reversesAdjustmentId: null,
    }
    recordOperation(requestResults.current, 'consumption', requestId, signature, movementId)
    setMovements((currentMovements) => [movement, ...currentMovements])
    return movementId
  }, [items])

  const recordHealthMedicineConsumption = useCallback((
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ itemId, ...input })
    const replay = requestResult(requestResults.current, 'health-medicine', requestId, signature)
    if (replay) return replay

    const item = items.find((entry) => entry.id === itemId)
    if (!item || item.category !== 'medicine' || !item.isActive) {
      throw new Error('Choose an active medicine item for the health event.')
    }
    if (!isValidQuantity(input.quantity) || input.quantity <= 0) {
      throw new Error('Enter a positive medicine quantity with no more than three decimal places.')
    }
    if (Boolean(input.animalId) === Boolean(input.batchId)) {
      throw new Error('A medicine event must link to exactly one animal or poultry batch.')
    }
    if (projectStockBalance(item.quantityOnHand, -input.quantity) < 0) {
      throw new Error('The medicine quantity exceeds available stock.')
    }

    const movementId = `demo-inventory-health-medicine-${window.crypto.randomUUID()}`
    const movement: InventoryMovement = {
      id: movementId,
      itemId,
      type: 'consumption',
      date: input.consumedOn,
      quantityDelta: -input.quantity,
      sourceLabel: 'Health event · linked medicine use',
      details: input.notes,
      createdAt: new Date().toISOString(),
      reversesAdjustmentId: null,
    }
    recordOperation(requestResults.current, 'health-medicine', requestId, signature, movementId)
    setMovements((currentMovements) => [movement, ...currentMovements])
    return movementId
  }, [items])

  const recordSale = useCallback((
    itemId: string,
    quantity: number,
    soldOn: string,
    reference: string | null,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ itemId, quantity, soldOn, reference })
    const replay = requestResult(requestResults.current, 'sale', requestId, signature)
    if (replay) return replay

    const item = items.find((entry) => entry.id === itemId)
    if (!item || item.category !== 'product' || !item.isActive) {
      throw new Error('Only active product inventory items can be sold.')
    }
    if (!isValidQuantity(quantity) || quantity <= 0 || item.quantityOnHand < quantity) {
      throw new Error('The sale quantity exceeds available product stock.')
    }

    const movementId = `demo-inventory-sale-${window.crypto.randomUUID()}`
    const movement: InventoryMovement = {
      id: movementId,
      itemId,
      type: 'sale',
      date: soldOn,
      quantityDelta: -quantity,
      sourceLabel: `Product sale${reference ? ` · ${reference}` : ''}`,
      details: null,
      createdAt: new Date().toISOString(),
      reversesAdjustmentId: null,
    }
    recordOperation(requestResults.current, 'sale', requestId, signature, movementId)
    setMovements((currentMovements) => [movement, ...currentMovements])
    return movementId
  }, [items])

  const recordPurchase = useCallback((
    itemId: string,
    quantity: number,
    purchasedOn: string,
    reference: string | null,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ itemId, quantity, purchasedOn, reference })
    const replay = requestResult(requestResults.current, 'purchase', requestId, signature)
    if (replay) return replay

    const item = items.find((entry) => entry.id === itemId)
    if (!item || !item.isActive) {
      throw new Error('Only active inventory items can receive a new purchase.')
    }
    if (!isValidQuantity(quantity) || quantity <= 0) {
      throw new Error('Enter a positive purchase quantity with no more than three decimal places.')
    }

    const movementId = `demo-inventory-purchase-${window.crypto.randomUUID()}`
    const movement: InventoryMovement = {
      id: movementId,
      itemId,
      type: 'receipt',
      date: purchasedOn,
      quantityDelta: quantity,
      sourceLabel: `Purchase receipt${reference ? ` · ${reference}` : ''}`,
      details: null,
      createdAt: new Date().toISOString(),
      reversesAdjustmentId: null,
    }
    recordOperation(requestResults.current, 'purchase', requestId, signature, movementId)
    setMovements((currentMovements) => [movement, ...currentMovements])
    return movementId
  }, [items])

  const recordProduction = useCallback((
    itemId: string,
    quantity: number,
    recordedOn: string,
    sourceLabel: string,
    requestId: string,
  ) => {
    const signature = JSON.stringify({ itemId, quantity, recordedOn, sourceLabel })
    const replay = requestResult(requestResults.current, 'production', requestId, signature)
    if (replay) return replay

    const item = items.find((entry) => entry.id === itemId)
    if (!item || item.category !== 'product' || !item.isActive) {
      throw new Error('Production requires an active product inventory item.')
    }
    if (!isValidQuantity(quantity) || quantity <= 0) {
      throw new Error('Enter a positive production quantity with no more than three decimal places.')
    }
    const movementId = `demo-inventory-production-${window.crypto.randomUUID()}`
    const movement: InventoryMovement = {
      id: movementId,
      itemId,
      type: 'production',
      date: recordedOn,
      quantityDelta: quantity,
      sourceLabel: `Production · ${sourceLabel}`,
      details: null,
      createdAt: new Date().toISOString(),
      reversesAdjustmentId: null,
    }
    recordOperation(requestResults.current, 'production', requestId, signature, movementId)
    setMovements((currentMovements) => [movement, ...currentMovements])
    return movementId
  }, [items])

  const value = useMemo<DemoInventoryStore>(() => ({
    items,
    saveItem,
    retireItem,
    canChangeClassification,
    getHistory,
    recordAdjustment,
    recordConsumption,
    recordHealthMedicineConsumption,
    recordSale,
    recordPurchase,
    recordProduction,
  }), [
    canChangeClassification,
    getHistory,
    items,
    recordAdjustment,
    recordConsumption,
    recordHealthMedicineConsumption,
    recordPurchase,
    recordProduction,
    recordSale,
    retireItem,
    saveItem,
  ])

  return <DemoInventoryContext.Provider value={value}>{children}</DemoInventoryContext.Provider>
}

export function useDemoInventory() {
  return useContext(DemoInventoryContext)
}
