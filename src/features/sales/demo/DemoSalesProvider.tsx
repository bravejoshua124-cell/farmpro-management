import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { useDemoInventory } from '../../inventory/demo/DemoInventoryProvider'
import { useDemoLivestock } from '../../livestock/demo/DemoLivestockProvider'
import { useDemoPoultry } from '../../poultry/demo/DemoPoultryProvider'
import { demoFarmId } from '../../farms/demo/farmDemoData'
import { demoSalesCustomers, demoSalesRecords } from './salesDemoData'
import { paymentFormSchema, saleFormSchema } from '../model/salesFormSchema'
import type {
  DemoSalesStore,
  PaymentInput,
  SaleDetails,
  SaleInput,
  SalePayment,
  SaleRecord,
  SaleSourceOption,
  SalesOptions,
} from '../model/salesTypes'
import {
  calculateSaleTotal,
  getSalePaymentStatus,
  isSaleTotalWithinDatabaseLimit,
  toWholeAmount,
  validateSaleSourceAvailability,
} from '../salesUtils'

const DemoSalesContext = createContext<DemoSalesStore | null>(null)

export function DemoSalesProvider({ children }: { children: ReactNode }) {
  const emptyScenario = new URLSearchParams(window.location.search).get('scenario') === 'empty-sales'
  const [records, setRecords] = useState<SaleDetails[]>(() => (
    emptyScenario ? [] : demoSalesRecords.map((record) => ({ ...record, lines: [...record.lines], payments: [...record.payments] }))
  ))
  const [customers, setCustomers] = useState(() => demoSalesCustomers.map((customer) => ({ ...customer })))
  const requests = useRef(new Map<string, { signature: string; resultId: string }>())
  const inventory = useDemoInventory()
  const livestock = useDemoLivestock()
  const poultry = useDemoPoultry()

  const options = useMemo<SalesOptions>(() => {
    const products: SaleSourceOption[] = (inventory?.items ?? [])
      .filter((item) => item.category === 'product' && item.isActive && item.quantityOnHand > 0)
      .map((item) => ({
        id: item.id,
        type: 'product',
        label: item.name,
        unit: item.unit,
        available: String(item.quantityOnHand),
      }))
    const animals: SaleSourceOption[] = (livestock?.animals ?? [])
      .filter((animal) => animal.status === 'active')
      .map((animal) => ({
        id: animal.id,
        type: 'animal',
        label: animal.name || animal.tagCode || animal.species,
        unit: null,
        available: '1',
      }))
    const batches: SaleSourceOption[] = (poultry?.batches ?? [])
      .filter((batch) => batch.currentCount > 0)
      .map((batch) => ({
        id: batch.id,
        type: 'batch',
        label: batch.batchName || `${batch.species} · ${batch.purpose}`,
        unit: 'birds',
        available: String(batch.currentCount),
      }))
    return { customers: customers.map((customer) => ({ ...customer })), products, animals, batches }
  }, [customers, inventory?.items, livestock?.animals, poultry?.batches])

  const saveCustomer = useCallback((customer: SalesOptions['customers'][number]) => {
    setCustomers((current) => current.some((entry) => entry.id === customer.id)
      ? current.map((entry) => entry.id === customer.id ? { ...customer } : entry)
      : [...current, { ...customer }])
  }, [])

  const removeCustomer = useCallback((customerId: string) => {
    setCustomers((current) => current.filter((entry) => entry.id !== customerId))
  }, [])

  const sales = useMemo<SaleRecord[]>(() => records.map((record) => {
    const paidAmount = record.payments.reduce(
      (total, payment) => total + toWholeAmount(payment.amount),
      0n,
    )
    const balanceAmount = toWholeAmount(record.totalAmount) - paidAmount
    return {
      ...record,
      paidAmount: paidAmount.toString(),
      balanceAmount: balanceAmount.toString(),
      paymentStatus: getSalePaymentStatus(record.totalAmount, paidAmount, balanceAmount),
    }
  }), [records])

  const getDetails = useCallback((saleId: string): SaleDetails => {
    const record = records.find((sale) => sale.id === saleId)
    if (!record) throw new Error('This sale could not be found in the demo records.')
    const sale = sales.find((item) => item.id === saleId)
    if (!sale) throw new Error('This sale could not be found in the demo records.')
    return { ...record, ...sale, lines: [...record.lines], payments: [...record.payments] }
  }, [records, sales])

  const createSale = useCallback(async (input: SaleInput, requestId: string) => {
    const signature = JSON.stringify(input)
    const previous = requests.current.get(`sale:${requestId}`)
    if (previous) {
      if (previous.signature !== signature) {
        throw new Error('This request ID was already used for a different demo sale.')
      }
      return previous.resultId
    }
    if (!inventory || !livestock || !poultry) throw new Error('The local sales preview is unavailable.')

    const parsed = saleFormSchema.safeParse({
      customerId: input.customerId ?? '',
      soldOn: input.soldOn,
      reference: input.reference ?? '',
      notes: input.notes ?? '',
      lines: input.lines,
    })
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Review the sale details and try again.')
    if (input.customerId && !options.customers.some((customer) => customer.id === input.customerId)) {
      throw new Error('Choose a customer available in the demo records.')
    }
    const sourceErrors = validateSaleSourceAvailability(input.lines, options)
    if (sourceErrors.size) throw new Error([...sourceErrors.values()][0])
    const total = calculateSaleTotal(input.lines)
    if (!isSaleTotalWithinDatabaseLimit(total)) {
      throw new Error('The sale total exceeds the supported whole-unit currency range.')
    }

    const saleId = `demo-sale-${window.crypto.randomUUID()}`
    input.lines.forEach((line, index) => {
      const request = `${requestId}:${index}`
      if (line.sourceType === 'product') {
        inventory.recordSale(line.sourceId, Number(line.quantity), input.soldOn, input.reference, request)
      } else if (line.sourceType === 'batch') {
        poultry.recordSale(line.sourceId, Number(line.quantity), input.soldOn, input.reference, request)
      } else {
        const source = options.animals.find((animal) => animal.id === line.sourceId)
        if (!source) throw new Error('This animal is no longer available for sale.')
        livestock.recordSale(
          line.sourceId,
          input.soldOn,
          input.reference,
          input.customerId ? options.customers.find((customer) => customer.id === input.customerId)?.name ?? null : null,
          saleId,
          calculateSaleTotal([line]).toString(),
        )
      }
    })

    const customer = input.customerId
      ? options.customers.find((option) => option.id === input.customerId)
      : undefined
    const lines: SaleDetails['lines'] = input.lines.map((line, index) => {
      const source = [
        ...options.products,
        ...options.animals,
        ...options.batches,
      ].find((option) => option.type === line.sourceType && option.id === line.sourceId)
      if (!source) throw new Error('A selected sale source is no longer available.')
      return {
        id: `${saleId}-line-${index + 1}`,
        sourceType: line.sourceType,
        sourceId: line.sourceId,
        sourceLabel: source.label,
        unit: source.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      }
    })
    const saved: SaleDetails = {
      id: saleId,
      farmId: demoFarmId,
      customerId: input.customerId,
      customerName: customer?.name ?? null,
      soldOn: input.soldOn,
      reference: input.reference,
      notes: input.notes,
      createdAt: new Date().toISOString(),
      lineCount: lines.length,
      totalAmount: total.toString(),
      paidAmount: '0',
      balanceAmount: total.toString(),
      paymentStatus: total === 0n ? 'settled' : 'unpaid',
      lines,
      payments: [],
    }
    requests.current.set(`sale:${requestId}`, { signature, resultId: saleId })
    setRecords((current) => [saved, ...current])
    return saleId
  }, [inventory, livestock, options, poultry])

  const recordPayment = useCallback(async (saleId: string, input: PaymentInput, requestId: string) => {
    const signature = JSON.stringify({ saleId, ...input })
    const previous = requests.current.get(`payment:${requestId}`)
    if (previous) {
      if (previous.signature !== signature) {
        throw new Error('This request ID was already used for a different demo payment.')
      }
      return previous.resultId
    }
    const parsed = paymentFormSchema.safeParse({
      amount: input.amount,
      paidOn: input.paidOn,
      method: input.method,
      reference: input.reference ?? '',
    })
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Review the payment details and try again.')
    const sale = sales.find((record) => record.id === saleId)
    if (!sale) throw new Error('This sale could not be found in the demo records.')
    const amount = toWholeAmount(input.amount)
    if (amount > toWholeAmount(sale.balanceAmount)) {
      throw new Error('The payment exceeds the current outstanding balance.')
    }

    const paymentId = `demo-payment-${window.crypto.randomUUID()}`
    const payment: SalePayment = {
      id: paymentId,
      amount: amount.toString(),
      paidOn: input.paidOn,
      method: input.method || null,
      reference: input.reference,
    }
    requests.current.set(`payment:${requestId}`, { signature, resultId: paymentId })
    setRecords((current) => current.map((record) => (
      record.id === saleId ? { ...record, payments: [payment, ...record.payments] } : record
    )))
    return paymentId
  }, [sales])

  const value = useMemo<DemoSalesStore>(() => ({
    sales,
    options,
    saveCustomer,
    removeCustomer,
    getDetails,
    createSale,
    recordPayment,
  }), [createSale, getDetails, options, recordPayment, removeCustomer, sales, saveCustomer])

  return <DemoSalesContext.Provider value={value}>{children}</DemoSalesContext.Provider>
}

export function useDemoSales() {
  return useContext(DemoSalesContext)
}
