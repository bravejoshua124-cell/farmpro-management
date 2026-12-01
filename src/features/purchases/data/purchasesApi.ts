import type { SupabaseClient } from '@supabase/supabase-js'
import { paymentMethods, type PaymentMethod } from '../../../shared/paymentMethods'
import { getPurchasePaymentStatus } from '../purchaseUtils'
import type {
  PurchaseDetails,
  PurchaseInput,
  PurchaseItemOption,
  PurchaseLine,
  PurchasePayment,
  PurchasePaymentInput,
  PurchaseRecord,
  PurchaseSupplierOption,
  PurchasesOptions,
} from '../model/purchaseTypes'

const pageSize = 500
const purchaseColumns = 'id, farm_id, supplier_id, purchased_on, reference, notes, created_at'

export class PurchasesOperationOutcomeError extends Error {
  constructor(
    message: string,
    readonly outcomeUnknown: boolean,
    readonly retrySameRequestOnly = outcomeUnknown,
  ) {
    super(message)
    this.name = 'PurchasesOperationOutcomeError'
  }
}

interface PurchaseRow {
  id: string
  farm_id: string
  supplier_id: string | null
  purchased_on: string
  reference: string | null
  notes: string | null
  created_at: string
}

interface TotalRow {
  purchase_id: string
  total_amount: number | string
}

interface BalanceRow {
  target_id: string
  total_amount: number | string
  paid_amount: number | string
  balance_amount: number | string
}

interface CounterpartyRow {
  id: string
  name: string
  role: string
}

interface PurchaseLineCountRow {
  purchase_id: string
}

interface ItemRow {
  id: string
  farm_id: string
  name: string
  category: string
  unit: string
  is_active: boolean
}

interface PurchaseLineRow {
  id: string
  purchase_id: string
  item_id: string
  quantity: number | string
  unit_cost: number | string
}

interface PaymentRow {
  id: string
  amount: number | string
  paid_on: string
  method: PaymentMethod | null
  reference: string | null
}

interface ItemLabelRow {
  id: string
  name: string
  unit: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isPositiveQuantity(value: unknown): value is number | string {
  if ((typeof value !== 'number' && typeof value !== 'string')
    || (typeof value === 'number' && !Number.isFinite(value))) return false
  const text = String(value).trim()
  if (!/^\d+(?:\.\d{1,3})?$/.test(text)) return false
  const [whole, fraction = ''] = text.split('.')
  const milli = BigInt(whole) * 1000n + BigInt((fraction + '000').slice(0, 3))
  return milli > 0n && milli <= 999_999_999_999n
}

function isWholeNumeric(value: unknown): value is number | string {
  if ((typeof value !== 'number' && typeof value !== 'string')
    || (typeof value === 'number' && !Number.isFinite(value))) return false
  const text = String(value).trim()
  return /^\d{1,18}(?:\.0+)?$/.test(text)
}

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (paymentMethods as readonly string[]).includes(value)
}

function isPurchaseRow(value: unknown): value is PurchaseRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && isNullableString(value.supplier_id)
    && typeof value.purchased_on === 'string'
    && isNullableString(value.reference)
    && isNullableString(value.notes)
    && typeof value.created_at === 'string'
}

function isTotalRow(value: unknown): value is TotalRow {
  return isObject(value) && typeof value.purchase_id === 'string' && isWholeNumeric(value.total_amount)
}

function isBalanceRow(value: unknown): value is BalanceRow {
  return isObject(value)
    && typeof value.target_id === 'string'
    && isWholeNumeric(value.total_amount)
    && isWholeNumeric(value.paid_amount)
    && isWholeNumeric(value.balance_amount)
}

function isCounterpartyRow(value: unknown): value is CounterpartyRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.role === 'string'
}

function isPurchaseLineCountRow(value: unknown): value is PurchaseLineCountRow {
  return isObject(value) && typeof value.purchase_id === 'string'
}

function isItemRow(value: unknown): value is ItemRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && typeof value.name === 'string'
    && typeof value.category === 'string'
    && typeof value.unit === 'string'
    && typeof value.is_active === 'boolean'
}

function isPurchaseLineRow(value: unknown): value is PurchaseLineRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.purchase_id === 'string'
    && typeof value.item_id === 'string'
    && isPositiveQuantity(value.quantity)
    && isWholeNumeric(value.unit_cost)
}

function isPaymentRow(value: unknown): value is PaymentRow {
  return isObject(value)
    && typeof value.id === 'string'
    && isWholeNumeric(value.amount)
    && typeof value.paid_on === 'string'
    && (value.method === null || isPaymentMethod(value.method))
    && isNullableString(value.reference)
}

function isItemLabelRow(value: unknown): value is ItemLabelRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.unit === 'string'
}

function requireRows<T>(
  value: unknown,
  isRow: (row: unknown) => row is T,
  resource: string,
): T[] {
  if (!Array.isArray(value) || !value.every(isRow)) {
    throw new Error(`The ${resource} response did not match the expected format.`)
  }
  return value
}

async function readAllPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
  isRow: (row: unknown) => row is T,
  resource: string,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await loadPage(from, from + pageSize - 1)
    if (error) throw error
    const page = requireRows(data, isRow, resource)
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

function readWholeAmount(value: number | string, resource: string) {
  if (!isWholeNumeric(value)) throw new Error(`The ${resource} response contained a non-whole currency amount.`)
  return BigInt(String(value).split('.')[0]).toString()
}

export async function getPurchasesOverview(
  client: SupabaseClient,
  farmId: string,
): Promise<{ purchases: PurchaseRecord[]; options: PurchasesOptions }> {
  const [
    purchaseRows,
    totalRows,
    balanceRows,
    supplierRows,
    lineCountRows,
    itemRows,
  ] = await Promise.all([
    readAllPages(
      (from, to) => client.from('purchases').select(purchaseColumns)
        .eq('farm_id', farmId).order('purchased_on', { ascending: false }).order('id').range(from, to),
      isPurchaseRow,
      'purchase',
    ),
    readAllPages(
      (from, to) => client.from('purchase_totals').select('purchase_id, total_amount')
        .eq('farm_id', farmId).order('purchase_id').range(from, to),
      isTotalRow,
      'purchase total',
    ),
    readAllPages(
      (from, to) => client.from('payment_balances')
        .select('target_id, total_amount, paid_amount, balance_amount')
        .eq('farm_id', farmId).eq('target_type', 'purchase').order('target_id').range(from, to),
      isBalanceRow,
      'purchase payment balance',
    ),
    readAllPages(
      (from, to) => client.from('counterparties').select('id, name, role')
        .eq('farm_id', farmId).order('name').range(from, to),
      isCounterpartyRow,
      'supplier',
    ),
    readAllPages(
      (from, to) => client.from('purchase_lines').select('purchase_id')
        .eq('farm_id', farmId).order('purchase_id').range(from, to),
      isPurchaseLineCountRow,
      'purchase line count',
    ),
    readAllPages(
      (from, to) => client.from('inventory_items')
        .select('id, farm_id, name, category, unit, is_active')
        .eq('farm_id', farmId).order('name').range(from, to),
      isItemRow,
      'inventory item',
    ),
  ])

  const totalByPurchaseId = new Map(
    totalRows.map((row) => [row.purchase_id, readWholeAmount(row.total_amount, 'purchase total')]),
  )
  const balanceByPurchaseId = new Map(balanceRows.map((row) => [row.target_id, row]))
  const supplierById = new Map(supplierRows.map((row) => [row.id, row]))
  const lineCountByPurchaseId = new Map<string, number>()
  for (const row of lineCountRows) {
    lineCountByPurchaseId.set(row.purchase_id, (lineCountByPurchaseId.get(row.purchase_id) ?? 0) + 1)
  }

  const purchases = purchaseRows.map((row) => {
    const total = totalByPurchaseId.get(row.id)
    const balance = balanceByPurchaseId.get(row.id)
    if (total === undefined || !balance) {
      throw new Error('A purchase is missing its calculated total or payment balance.')
    }
    const totalAmount = readWholeAmount(balance.total_amount, 'purchase payment balance')
    if (totalAmount !== total) throw new Error('A purchase total does not match the payment balance view.')
    const supplier = row.supplier_id ? supplierById.get(row.supplier_id) : undefined
    if (row.supplier_id && (!supplier || (supplier.role !== 'supplier' && supplier.role !== 'both'))) {
      throw new Error('A purchase refers to a supplier that is unavailable in this farm.')
    }
    const paidAmount = readWholeAmount(balance.paid_amount, 'purchase payment balance')
    const balanceAmount = readWholeAmount(balance.balance_amount, 'purchase payment balance')
    return {
      id: row.id,
      farmId: row.farm_id,
      supplierId: row.supplier_id,
      supplierName: supplier?.name ?? null,
      purchasedOn: row.purchased_on,
      reference: row.reference,
      notes: row.notes,
      createdAt: row.created_at,
      lineCount: lineCountByPurchaseId.get(row.id) ?? 0,
      totalAmount,
      paidAmount,
      balanceAmount,
      paymentStatus: getPurchasePaymentStatus(totalAmount, paidAmount, balanceAmount),
    }
  })

  return {
    purchases,
    options: {
      suppliers: supplierRows
        .filter((row) => row.role === 'supplier' || row.role === 'both')
        .map(({ id, name }): PurchaseSupplierOption => ({ id, name }))
        .sort((left, right) => left.name.localeCompare(right.name)),
      items: itemRows
        .filter((row) => row.is_active)
        .map(({ id, name, unit }): PurchaseItemOption => ({ id, name, unit }))
        .sort((left, right) => left.name.localeCompare(right.name)),
    },
  }
}

export async function getPurchaseDetails(
  client: SupabaseClient,
  farmId: string,
  purchaseId: string,
): Promise<PurchaseDetails> {
  const [purchaseResult, lineRows, paymentRows, totalResult, balanceResult] = await Promise.all([
    client.from('purchases').select(purchaseColumns).eq('farm_id', farmId).eq('id', purchaseId).maybeSingle(),
    readAllPages(
      (from, to) => client.from('purchase_lines')
        .select('id, purchase_id, item_id, quantity, unit_cost')
        .eq('farm_id', farmId).eq('purchase_id', purchaseId).order('id').range(from, to),
      isPurchaseLineRow,
      'purchase line',
    ),
    readAllPages(
      (from, to) => client.from('payments')
        .select('id, amount, paid_on, method, reference')
        .eq('farm_id', farmId).eq('purchase_id', purchaseId)
        .order('paid_on', { ascending: false }).order('created_at', { ascending: false }).range(from, to),
      isPaymentRow,
      'supplier payment',
    ),
    client.from('purchase_totals')
      .select('purchase_id, total_amount').eq('farm_id', farmId).eq('purchase_id', purchaseId).maybeSingle(),
    client.from('payment_balances')
      .select('target_id, total_amount, paid_amount, balance_amount')
      .eq('farm_id', farmId).eq('target_type', 'purchase').eq('target_id', purchaseId).maybeSingle(),
  ])
  for (const result of [purchaseResult, totalResult, balanceResult]) {
    if (result.error) throw result.error
  }
  if (!isPurchaseRow(purchaseResult.data)) {
    throw new Error('This purchase could not be found in your farm records.')
  }
  if (!isTotalRow(totalResult.data) || !isBalanceRow(balanceResult.data)) {
    throw new Error('This purchase is missing its calculated total or payment balance.')
  }
  if (lineRows.length === 0) throw new Error('This purchase does not contain any recorded line items.')

  const itemIds = [...new Set(lineRows.map((line) => line.item_id))]
  const [itemResult, supplierResult] = await Promise.all([
    client.from('inventory_items').select('id, name, unit')
      .eq('farm_id', farmId).in('id', itemIds),
    purchaseResult.data.supplier_id
      ? client.from('counterparties').select('id, name, role')
        .eq('farm_id', farmId).eq('id', purchaseResult.data.supplier_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const result of [itemResult, supplierResult]) {
    if (result.error) throw result.error
  }
  const items = requireRows(itemResult.data, isItemLabelRow, 'purchase inventory item')
  const itemById = new Map(items.map((row) => [row.id, row]))
  const lines: PurchaseLine[] = lineRows.map((line) => {
    const item = itemById.get(line.item_id)
    if (!item) throw new Error('A purchase line refers to an inventory item unavailable in this farm.')
    return {
      id: line.id,
      itemId: line.item_id,
      itemName: item.name,
      unit: item.unit,
      quantity: String(line.quantity),
      unitCost: readWholeAmount(line.unit_cost, 'purchase line cost'),
    }
  })

  const supplierData = supplierResult.data
  if (
    purchaseResult.data.supplier_id
    && (!isCounterpartyRow(supplierData)
      || (supplierData.role !== 'supplier' && supplierData.role !== 'both'))
  ) {
    throw new Error('The purchase supplier could not be found in this farm.')
  }

  const totalAmount = readWholeAmount(totalResult.data.total_amount, 'purchase total')
  const balanceTotal = readWholeAmount(balanceResult.data.total_amount, 'purchase payment balance')
  if (totalAmount !== balanceTotal) {
    throw new Error('A purchase total does not match the payment balance view.')
  }
  const paidAmount = readWholeAmount(balanceResult.data.paid_amount, 'purchase payment balance')
  const balanceAmount = readWholeAmount(balanceResult.data.balance_amount, 'purchase payment balance')
  const purchase: PurchaseRecord = {
    id: purchaseResult.data.id,
    farmId: purchaseResult.data.farm_id,
    supplierId: purchaseResult.data.supplier_id,
    supplierName: isCounterpartyRow(supplierData) ? supplierData.name : null,
    purchasedOn: purchaseResult.data.purchased_on,
    reference: purchaseResult.data.reference,
    notes: purchaseResult.data.notes,
    createdAt: purchaseResult.data.created_at,
    lineCount: lines.length,
    totalAmount,
    paidAmount,
    balanceAmount,
    paymentStatus: getPurchasePaymentStatus(totalAmount, paidAmount, balanceAmount),
  }
  return {
    ...purchase,
    lines,
    payments: paymentRows.map((row): PurchasePayment => ({
      id: row.id,
      amount: readWholeAmount(row.amount, 'supplier payment'),
      paidOn: row.paid_on,
      method: row.method,
      reference: row.reference,
    })),
  }
}

export async function createPurchase(
  client: SupabaseClient,
  farmId: string,
  requestId: string,
  input: PurchaseInput,
) {
  return callPurchasesOperation(client, 'create_purchase', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_supplier_id: input.supplierId,
    p_purchased_on: input.purchasedOn,
    p_reference: input.reference,
    p_notes: input.notes,
    p_lines: input.lines.map((line) => ({
      item_id: line.itemId,
      quantity: line.quantity,
      unit_cost: line.unitCost,
    })),
  })
}

export async function recordPurchasePayment(
  client: SupabaseClient,
  farmId: string,
  purchaseId: string,
  requestId: string,
  input: PurchasePaymentInput,
) {
  return callPurchasesOperation(client, 'record_payment', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_sale_id: null,
    p_purchase_id: purchaseId,
    p_expense_id: null,
    p_amount: input.amount,
    p_paid_on: input.paidOn,
    p_method: input.method || null,
    p_reference: input.reference,
  })
}

async function callPurchasesOperation(
  client: SupabaseClient,
  functionName: 'create_purchase' | 'record_payment',
  args: Record<string, unknown>,
) {
  let result: Awaited<ReturnType<typeof client.rpc>>
  try {
    result = await client.rpc(functionName, args)
  } catch (cause) {
    throw new PurchasesOperationOutcomeError(
      `The operation did not receive a confirmed response. Retry the same request safely. ${getPurchasesErrorMessage(cause)}`,
      true,
    )
  }
  if (result.error) {
    const unknown = !isObject(result.error) || typeof result.error.code !== 'string' || result.error.code === ''
    throw new PurchasesOperationOutcomeError(getPurchasesErrorMessage(result.error), unknown)
  }
  if (typeof result.data !== 'string') {
    throw new PurchasesOperationOutcomeError(
      'The operation response could not be verified. Retry the same request safely.',
      true,
    )
  }
  return result.data
}

export function getPurchasesErrorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : isObject(error) && typeof error.message === 'string'
    ? error.message
    : ''
  const message = raw.toLocaleLowerCase()
  if (!message) return 'The purchase operation could not be completed. Try again.'
  if (message.includes('not enough stock') || message.includes('balance is insufficient')) {
    return 'The purchase could not be posted because the inventory balance changed. Refresh and retry.'
  }
  if (message.includes('supplier') || message.includes('counterparty')) {
    return 'The selected supplier is unavailable for this farm. Refresh suppliers and try again.'
  }
  if (message.includes('payment') || message.includes('amount exceeds')) {
    return 'The payment could not be recorded. Refresh the purchase balance and check the amount.'
  }
  if (message.includes('duplicate') || message.includes('already exists') || message.includes('idempotency')) {
    return 'This request may already have been recorded. Refresh the purchase list before trying again.'
  }
  return 'The purchase operation could not be completed. Check the details and try again.'
}
