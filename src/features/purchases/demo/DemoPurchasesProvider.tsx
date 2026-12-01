import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { useDemoInventory } from '../../inventory/demo/DemoInventoryProvider'
import { purchaseFormSchema, purchasePaymentFormSchema } from '../model/purchaseFormSchema'
import type {
  DemoPurchasesStore,
  PurchaseDetails,
  PurchaseInput,
  PurchasePayment,
  PurchasePaymentInput,
  PurchaseRecord,
  PurchasesOptions,
} from '../model/purchaseTypes'
import {
  calculatePurchaseTotal,
  getPurchasePaymentStatus,
  isPurchaseTotalWithinDatabaseLimit,
  toWholePurchaseAmount,
} from '../purchaseUtils'
import { demoPurchaseSuppliers, demoPurchases } from './purchasesDemoData'

const DemoPurchasesContext = createContext<DemoPurchasesStore | null>(null)

function validationMessage(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? 'Check the purchase details and try again.'
}

function withCalculatedBalance(purchase: PurchaseDetails): PurchaseDetails {
  const total = toWholePurchaseAmount(purchase.totalAmount)
  const paid = purchase.payments.reduce(
    (sum, payment) => sum + toWholePurchaseAmount(payment.amount),
    0n,
  )
  const balance = total > paid ? total - paid : 0n
  const record: PurchaseRecord = {
    ...purchase,
    paidAmount: paid.toString(),
    balanceAmount: balance.toString(),
    paymentStatus: getPurchasePaymentStatus(total, paid, balance),
  }
  return { ...record, lines: purchase.lines, payments: purchase.payments }
}

function requestReplay(
  results: Map<string, { signature: string; id: string }>,
  operation: string,
  requestId: string,
  signature: string,
) {
  const previous = results.get(`${operation}:${requestId}`)
  if (!previous) return null
  if (previous.signature !== signature) {
    throw new Error('This request ID was already used for a different purchase operation.')
  }
  return previous.id
}

export function DemoPurchasesProvider({ children }: { children: ReactNode }) {
  const inventory = useDemoInventory()
  const emptyScenario = new URLSearchParams(window.location.search).get('scenario') === 'empty-purchases'
  const [records, setRecords] = useState<PurchaseDetails[]>(() => (
    emptyScenario ? [] : demoPurchases.map((purchase) => ({
      ...purchase,
      lines: purchase.lines.map((line) => ({ ...line })),
      payments: purchase.payments.map((entry) => ({ ...entry })),
    }))
  ))
  const [suppliers, setSuppliers] = useState(() => demoPurchaseSuppliers.map((supplier) => ({ ...supplier })))
  const requestResults = useRef(new Map<string, { signature: string; id: string }>())

  const purchases = useMemo(() => records.map(withCalculatedBalance), [records])
  const options = useMemo<PurchasesOptions>(() => ({
    suppliers: suppliers.map((supplier) => ({ ...supplier })),
    items: (inventory?.items ?? [])
      .filter((item) => item.isActive)
      .map(({ id, name, unit }) => ({ id, name, unit }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  }), [inventory, suppliers])

  const saveSupplier = useCallback((supplier: PurchasesOptions['suppliers'][number]) => {
    setSuppliers((current) => current.some((entry) => entry.id === supplier.id)
      ? current.map((entry) => entry.id === supplier.id ? { ...supplier } : entry)
      : [...current, { ...supplier }])
  }, [])

  const removeSupplier = useCallback((supplierId: string) => {
    setSuppliers((current) => current.filter((entry) => entry.id !== supplierId))
  }, [])

  const getDetails = useCallback((purchaseId: string) => {
    const purchase = purchases.find((record) => record.id === purchaseId)
    if (!purchase) throw new Error('This purchase could not be found in the local preview.')
    return {
      ...purchase,
      lines: purchase.lines.map((line) => ({ ...line })),
      payments: purchase.payments.map((entry) => ({ ...entry })),
    }
  }, [purchases])

  const createPurchase = useCallback(async (input: PurchaseInput, requestId: string) => {
    if (!inventory) throw new Error('The local inventory preview is unavailable.')
    const parsed = purchaseFormSchema.safeParse({
      supplierId: input.supplierId ?? '',
      purchasedOn: input.purchasedOn,
      reference: input.reference ?? '',
      notes: input.notes ?? '',
      lines: input.lines,
    })
    if (!parsed.success) throw new Error(validationMessage(parsed.error))
    const normalized: PurchaseInput = {
      supplierId: parsed.data.supplierId || null,
      purchasedOn: parsed.data.purchasedOn,
      reference: parsed.data.reference || null,
      notes: parsed.data.notes || null,
      lines: parsed.data.lines,
    }
    if (normalized.supplierId && !options.suppliers.some((supplier) => supplier.id === normalized.supplierId)) {
      throw new Error('Choose a supplier available in this farm, or leave supplier blank for a walk-in purchase.')
    }
    const itemById = new Map(options.items.map((item) => [item.id, item]))
    for (const line of normalized.lines) {
      if (!itemById.has(line.itemId)) {
        throw new Error('Choose an active inventory item for every purchase line.')
      }
    }
    const total = calculatePurchaseTotal(normalized.lines)
    if (!isPurchaseTotalWithinDatabaseLimit(total)) {
      throw new Error('The purchase total exceeds the supported whole-unit currency range.')
    }

    const signature = JSON.stringify(normalized)
    const replay = requestReplay(requestResults.current, 'purchase', requestId, signature)
    if (replay) return replay

    const id = `demo-purchase-${window.crypto.randomUUID()}`
    const now = new Date().toISOString()
    const lines = normalized.lines.map((line, index) => {
      const item = itemById.get(line.itemId)
      if (!item) throw new Error('A selected inventory item is unavailable. Refresh and retry.')
      inventory.recordPurchase(
        line.itemId,
        Number(line.quantity),
        normalized.purchasedOn,
        normalized.reference,
        `${requestId}:${index}`,
      )
      return {
        id: `${id}-line-${index + 1}`,
        itemId: line.itemId,
        itemName: item.name,
        unit: item.unit,
        quantity: line.quantity,
        unitCost: line.unitCost,
      }
    })
    const saved: PurchaseDetails = withCalculatedBalance({
      id,
      farmId: records[0]?.farmId ?? demoPurchases[0].farmId,
      supplierId: normalized.supplierId,
      supplierName: options.suppliers.find((supplier) => supplier.id === normalized.supplierId)?.name ?? null,
      purchasedOn: normalized.purchasedOn,
      reference: normalized.reference,
      notes: normalized.notes,
      createdAt: now,
      lineCount: lines.length,
      totalAmount: total.toString(),
      paidAmount: '0',
      balanceAmount: total.toString(),
      paymentStatus: 'unpaid',
      lines,
      payments: [],
    })
    requestResults.current.set(`purchase:${requestId}`, { signature, id })
    setRecords((current) => [saved, ...current])
    return id
  }, [inventory, options, records])

  const recordPayment = useCallback(async (
    purchaseId: string,
    input: PurchasePaymentInput,
    requestId: string,
  ) => {
    const parsed = purchasePaymentFormSchema.safeParse({
      amount: input.amount,
      paidOn: input.paidOn,
      method: input.method,
      reference: input.reference ?? '',
    })
    if (!parsed.success) throw new Error(validationMessage(parsed.error))
    const normalized: PurchasePaymentInput = {
      amount: parsed.data.amount,
      paidOn: parsed.data.paidOn,
      method: parsed.data.method,
      reference: parsed.data.reference || null,
    }
    const signature = JSON.stringify({ purchaseId, ...normalized })
    const replay = requestReplay(requestResults.current, 'payment', requestId, signature)
    if (replay) return replay

    const purchase = purchases.find((record) => record.id === purchaseId)
    if (!purchase) throw new Error('This purchase could not be found in the local preview.')
    const amount = toWholePurchaseAmount(normalized.amount)
    if (amount > toWholePurchaseAmount(purchase.balanceAmount)) {
      throw new Error('The payment amount exceeds the outstanding purchase balance.')
    }
    const paymentId = `demo-purchase-payment-${window.crypto.randomUUID()}`
    const payment: PurchasePayment = {
      id: paymentId,
      amount: normalized.amount,
      paidOn: normalized.paidOn,
      method: normalized.method || null,
      reference: normalized.reference,
    }
    requestResults.current.set(`payment:${requestId}`, { signature, id: paymentId })
    setRecords((current) => current.map((record) => record.id === purchaseId
      ? { ...record, payments: [payment, ...record.payments] }
      : record))
    return paymentId
  }, [purchases])

  const value = useMemo<DemoPurchasesStore>(() => ({
    purchases,
    options,
    getDetails,
    saveSupplier,
    removeSupplier,
    createPurchase,
    recordPayment,
  }), [createPurchase, getDetails, options, purchases, recordPayment, removeSupplier, saveSupplier])

  return <DemoPurchasesContext.Provider value={value}>{children}</DemoPurchasesContext.Provider>
}

export function useDemoPurchases() {
  return useContext(DemoPurchasesContext)
}
