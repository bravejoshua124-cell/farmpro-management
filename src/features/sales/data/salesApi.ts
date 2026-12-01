import type { SupabaseClient } from '@supabase/supabase-js'
import { getSalePaymentStatus } from '../salesUtils'
import type {
  PaymentInput,
  PaymentMethod,
  SaleDetails,
  SaleInput,
  SaleLine,
  SaleRecord,
  SaleSourceOption,
  SalesOptions,
} from '../model/salesTypes'

const pageSize = 500
const saleColumns = 'id, farm_id, customer_id, sold_on, reference, notes, created_at'

export class SalesOperationOutcomeError extends Error {
  constructor(
    message: string,
    readonly outcomeUnknown: boolean,
    readonly retrySameRequestOnly = outcomeUnknown,
  ) {
    super(message)
    this.name = 'SalesOperationOutcomeError'
  }
}

interface SaleRow {
  id: string
  farm_id: string
  customer_id: string | null
  sold_on: string
  reference: string | null
  notes: string | null
  created_at: string
}

interface TotalRow {
  sale_id: string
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

interface SaleLineCountRow {
  sale_id: string
}

interface ProductRow {
  id: string
  farm_id: string
  name: string
  category: string
  unit: string
  is_active: boolean
}

interface QuantityBalanceRow {
  item_id: string
  quantity_on_hand: number | string
}

interface AnimalRow {
  id: string
  farm_id: string
  species: string
  tag_code: string | null
  name: string | null
}

interface AnimalStatusRow {
  animal_id: string
  status: string
}

interface BatchRow {
  id: string
  farm_id: string
  species: string
  purpose: string
  batch_name: string | null
}

interface BatchBalanceRow {
  batch_id: string
  current_count: number | string
}

interface SaleLineRow {
  id: string
  sale_id: string
  item_id: string | null
  animal_id: string | null
  batch_id: string | null
  quantity: number | string
  unit_price: number | string
}

interface PaymentRow {
  id: string
  amount: number | string
  paid_on: string
  method: PaymentMethod | null
  reference: string | null
}

interface SourceLabelRow {
  id: string
  name?: string
  unit?: string
  species?: string
  tag_code?: string | null
  batch_name?: string | null
  purpose?: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNumeric(value: unknown): value is number | string {
  return (typeof value === 'number' && Number.isFinite(value))
    || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isWholeNumeric(value: unknown): value is number | string {
  return isNumeric(value) && /^\d+(?:\.0+)?$/.test(String(value))
}

function isSaleRow(value: unknown): value is SaleRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && isNullableString(value.customer_id)
    && typeof value.sold_on === 'string'
    && isNullableString(value.reference)
    && isNullableString(value.notes)
    && typeof value.created_at === 'string'
}

function isTotalRow(value: unknown): value is TotalRow {
  return isObject(value) && typeof value.sale_id === 'string' && isWholeNumeric(value.total_amount)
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

function isSaleLineCountRow(value: unknown): value is SaleLineCountRow {
  return isObject(value) && typeof value.sale_id === 'string'
}

function isProductRow(value: unknown): value is ProductRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && typeof value.name === 'string'
    && typeof value.category === 'string'
    && typeof value.unit === 'string'
    && typeof value.is_active === 'boolean'
}

function isQuantityBalanceRow(value: unknown): value is QuantityBalanceRow {
  return isObject(value) && typeof value.item_id === 'string' && isNumeric(value.quantity_on_hand)
}

function isAnimalRow(value: unknown): value is AnimalRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && typeof value.species === 'string'
    && isNullableString(value.tag_code)
    && isNullableString(value.name)
}

function isAnimalStatusRow(value: unknown): value is AnimalStatusRow {
  return isObject(value)
    && typeof value.animal_id === 'string'
    && ['active', 'sold', 'dead'].includes(String(value.status))
}

function isBatchRow(value: unknown): value is BatchRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && typeof value.species === 'string'
    && typeof value.purpose === 'string'
    && isNullableString(value.batch_name)
}

function isBatchBalanceRow(value: unknown): value is BatchBalanceRow {
  return isObject(value) && typeof value.batch_id === 'string' && isNumeric(value.current_count)
}

function isSaleLineRow(value: unknown): value is SaleLineRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.sale_id === 'string'
    && isNullableString(value.item_id)
    && isNullableString(value.animal_id)
    && isNullableString(value.batch_id)
    && isNumeric(value.quantity)
    && Number(value.quantity) > 0
    && [value.item_id, value.animal_id, value.batch_id].filter((id) => typeof id === 'string').length === 1
    && isWholeNumeric(value.unit_price)
}

function isPaymentRow(value: unknown): value is PaymentRow {
  return isObject(value)
    && typeof value.id === 'string'
    && isWholeNumeric(value.amount)
    && typeof value.paid_on === 'string'
    && (value.method === null || isPaymentMethod(value.method))
    && isNullableString(value.reference)
}

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return ['cash', 'bank_transfer', 'mobile_money', 'card', 'other'].includes(String(value))
}

function isSourceLabelRow(value: unknown): value is SourceLabelRow {
  return isObject(value) && typeof value.id === 'string'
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

function readAvailableQuantity(value: number | string, resource: string) {
  const quantity = Number(value)
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new Error(`The ${resource} response contained an invalid available quantity.`)
  }
  return String(value)
}

function labelForAnimal(animal: AnimalRow) {
  return animal.name || animal.tag_code || animal.species
}

function labelForBatch(batch: BatchRow) {
  return batch.batch_name || `${batch.species} · ${batch.purpose}`
}

function mapOptions(
  customers: CounterpartyRow[],
  products: ProductRow[],
  productBalances: QuantityBalanceRow[],
  animals: AnimalRow[],
  animalStatuses: AnimalStatusRow[],
  batches: BatchRow[],
  batchBalances: BatchBalanceRow[],
): SalesOptions {
  const productBalanceById = new Map(productBalances.map((row) => [row.item_id, row.quantity_on_hand]))
  const animalStatusById = new Map(animalStatuses.map((row) => [row.animal_id, row.status]))
  const batchBalanceById = new Map(batchBalances.map((row) => [row.batch_id, row.current_count]))

  return {
    customers: customers
      .filter((row) => row.role === 'customer' || row.role === 'both')
      .map(({ id, name }) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    products: products
      .filter((row) => row.category === 'product' && row.is_active)
      .map((row): SaleSourceOption => ({
        id: row.id,
        type: 'product',
        label: row.name,
        unit: row.unit,
        available: readAvailableQuantity(productBalanceById.get(row.id) ?? 0, 'product stock'),
      }))
      .filter((row) => Number(row.available) > 0),
    animals: animals
      .filter((row) => animalStatusById.get(row.id) === 'active')
      .map((row): SaleSourceOption => ({
        id: row.id,
        type: 'animal',
        label: labelForAnimal(row),
        unit: null,
        available: '1',
      })),
    batches: batches
      .map((row): SaleSourceOption => ({
        id: row.id,
        type: 'batch',
        label: labelForBatch(row),
        unit: 'birds',
        available: readAvailableQuantity(batchBalanceById.get(row.id) ?? 0, 'poultry balance'),
      }))
      .filter((row) => Number(row.available) > 0),
  }
}

export async function getSalesOverview(
  client: SupabaseClient,
  farmId: string,
): Promise<{ sales: SaleRecord[]; options: SalesOptions }> {
  const [
    saleRows,
    totalRows,
    balanceRows,
    customerRows,
    lineCountRows,
    productRows,
    productBalanceRows,
    animalRows,
    animalStatusRows,
    batchRows,
    batchBalanceRows,
  ] = await Promise.all([
    readAllPages(
      (from, to) => client.from('sales').select(saleColumns)
        .eq('farm_id', farmId).order('sold_on', { ascending: false }).order('id').range(from, to),
      isSaleRow,
      'sale',
    ),
    readAllPages(
      (from, to) => client.from('sale_totals').select('sale_id, total_amount')
        .eq('farm_id', farmId).order('sale_id').range(from, to),
      isTotalRow,
      'sale total',
    ),
    readAllPages(
      (from, to) => client.from('payment_balances').select('target_id, total_amount, paid_amount, balance_amount')
        .eq('farm_id', farmId).eq('target_type', 'sale').order('target_id').range(from, to),
      isBalanceRow,
      'sale payment balance',
    ),
    readAllPages(
      (from, to) => client.from('counterparties').select('id, name, role')
        .eq('farm_id', farmId).order('name').range(from, to),
      isCounterpartyRow,
      'customer',
    ),
    readAllPages(
      (from, to) => client.from('sale_lines').select('sale_id')
        .eq('farm_id', farmId).order('sale_id').range(from, to),
      isSaleLineCountRow,
      'sale line count',
    ),
    readAllPages(
      (from, to) => client.from('inventory_items').select('id, farm_id, name, category, unit, is_active')
        .eq('farm_id', farmId).order('name').range(from, to),
      isProductRow,
      'product item',
    ),
    readAllPages(
      (from, to) => client.from('inventory_balances').select('item_id, quantity_on_hand')
        .eq('farm_id', farmId).order('item_id').range(from, to),
      isQuantityBalanceRow,
      'product stock balance',
    ),
    readAllPages(
      (from, to) => client.from('animals').select('id, farm_id, species, tag_code, name')
        .eq('farm_id', farmId).order('id').range(from, to),
      isAnimalRow,
      'animal',
    ),
    readAllPages(
      (from, to) => client.from('animal_status').select('animal_id, status')
        .eq('farm_id', farmId).order('animal_id').range(from, to),
      isAnimalStatusRow,
      'animal status',
    ),
    readAllPages(
      (from, to) => client.from('poultry_batches').select('id, farm_id, species, purpose, batch_name')
        .eq('farm_id', farmId).order('id').range(from, to),
      isBatchRow,
      'poultry batch',
    ),
    readAllPages(
      (from, to) => client.from('poultry_batch_balances').select('batch_id, current_count')
        .eq('farm_id', farmId).order('batch_id').range(from, to),
      isBatchBalanceRow,
      'poultry balance',
    ),
  ])

  const totalBySaleId = new Map(totalRows.map((row) => [row.sale_id, readWholeAmount(row.total_amount, 'sale total')]))
  const balanceBySaleId = new Map(balanceRows.map((row) => [row.target_id, row]))
  const customerById = new Map(customerRows.map((row) => [row.id, row]))
  const lineCountBySaleId = new Map<string, number>()
  for (const row of lineCountRows) {
    lineCountBySaleId.set(row.sale_id, (lineCountBySaleId.get(row.sale_id) ?? 0) + 1)
  }
  const options = mapOptions(
    customerRows,
    productRows,
    productBalanceRows,
    animalRows,
    animalStatusRows,
    batchRows,
    batchBalanceRows,
  )

  const sales = saleRows.map((row) => {
    const total = totalBySaleId.get(row.id)
    const balance = balanceBySaleId.get(row.id)
    if (total === undefined || !balance) {
      throw new Error('A sale is missing its calculated total or payment balance.')
    }
    const totalAmount = readWholeAmount(balance.total_amount, 'sale payment balance')
    if (totalAmount !== total) throw new Error('A sale total does not match the payment balance view.')
    const paidAmount = readWholeAmount(balance.paid_amount, 'sale payment balance')
    const balanceAmount = readWholeAmount(balance.balance_amount, 'sale payment balance')
    const customer = row.customer_id ? customerById.get(row.customer_id) : undefined
    if (row.customer_id && !customer) throw new Error('A sale refers to a customer that is unavailable in this farm.')
    return {
      id: row.id,
      farmId: row.farm_id,
      customerId: row.customer_id,
      customerName: customer?.name ?? null,
      soldOn: row.sold_on,
      reference: row.reference,
      notes: row.notes,
      createdAt: row.created_at,
      lineCount: lineCountBySaleId.get(row.id) ?? 0,
      totalAmount,
      paidAmount,
      balanceAmount,
      paymentStatus: getSalePaymentStatus(totalAmount, paidAmount, balanceAmount),
    }
  })

  return { sales, options }
}

export async function getSaleDetails(
  client: SupabaseClient,
  farmId: string,
  saleId: string,
): Promise<SaleDetails> {
  const [saleResult, lineRows, paymentRows, totalResult, balanceResult] = await Promise.all([
    client.from('sales').select(saleColumns).eq('farm_id', farmId).eq('id', saleId).maybeSingle(),
    readAllPages(
      (from, to) => client.from('sale_lines')
        .select('id, sale_id, item_id, animal_id, batch_id, quantity, unit_price')
        .eq('farm_id', farmId).eq('sale_id', saleId).order('id').range(from, to),
      isSaleLineRow,
      'sale line',
    ),
    readAllPages(
      (from, to) => client.from('payments')
        .select('id, amount, paid_on, method, reference')
        .eq('farm_id', farmId).eq('sale_id', saleId)
        .order('paid_on', { ascending: false }).order('created_at', { ascending: false }).range(from, to),
      isPaymentRow,
      'sale payment',
    ),
    client.from('sale_totals').select('sale_id, total_amount').eq('farm_id', farmId).eq('sale_id', saleId).maybeSingle(),
    client.from('payment_balances')
      .select('target_id, total_amount, paid_amount, balance_amount')
      .eq('farm_id', farmId).eq('target_type', 'sale').eq('target_id', saleId).maybeSingle(),
  ])
  for (const result of [saleResult, totalResult, balanceResult]) {
    if (result.error) throw result.error
  }
  if (!isSaleRow(saleResult.data)) throw new Error('This sale could not be found in your farm records.')
  if (!isTotalRow(totalResult.data) || !isBalanceRow(balanceResult.data)) {
    throw new Error('This sale is missing its calculated total or payment balance.')
  }

  const lineSourceIds = {
    items: [...new Set(lineRows.map((line) => line.item_id).filter((id): id is string => Boolean(id)))],
    animals: [...new Set(lineRows.map((line) => line.animal_id).filter((id): id is string => Boolean(id)))],
    batches: [...new Set(lineRows.map((line) => line.batch_id).filter((id): id is string => Boolean(id)))],
  }
  const [itemRows, animalRows, batchRows, customerResult] = await Promise.all([
    lineSourceIds.items.length
      ? client.from('inventory_items').select('id, name, unit').eq('farm_id', farmId).in('id', lineSourceIds.items)
      : Promise.resolve({ data: [], error: null }),
    lineSourceIds.animals.length
      ? client.from('animals').select('id, name, tag_code, species').eq('farm_id', farmId).in('id', lineSourceIds.animals)
      : Promise.resolve({ data: [], error: null }),
    lineSourceIds.batches.length
      ? client.from('poultry_batches').select('id, batch_name, species, purpose').eq('farm_id', farmId).in('id', lineSourceIds.batches)
      : Promise.resolve({ data: [], error: null }),
    saleResult.data.customer_id
      ? client.from('counterparties').select('id, name').eq('farm_id', farmId).eq('id', saleResult.data.customer_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const result of [itemRows, animalRows, batchRows, customerResult]) {
    if (result.error) throw result.error
  }

  const items = requireRows(itemRows.data, isSourceLabelRow, 'sale product')
  const animals = requireRows(animalRows.data, isSourceLabelRow, 'sale animal')
  const batches = requireRows(batchRows.data, isSourceLabelRow, 'sale poultry batch')
  const itemById = new Map(items.map((row) => [row.id, row]))
  const animalById = new Map(animals.map((row) => [row.id, row]))
  const batchById = new Map(batches.map((row) => [row.id, row]))
  const lines: SaleLine[] = lineRows.map((line) => {
    if (line.item_id) {
      const source = itemById.get(line.item_id)
      if (!source || typeof source.name !== 'string' || typeof source.unit !== 'string') {
        throw new Error('A sale line refers to a product that is unavailable in this farm.')
      }
      return mapSaleLine(line, 'product', line.item_id, source.name, source.unit)
    }
    if (line.animal_id) {
      const source = animalById.get(line.animal_id)
      if (!source) throw new Error('A sale line refers to an animal that is unavailable in this farm.')
      return mapSaleLine(line, 'animal', line.animal_id, source.name || source.tag_code || source.species || 'Animal', null)
    }
    if (line.batch_id) {
      const source = batchById.get(line.batch_id)
      if (!source) throw new Error('A sale line refers to a poultry batch that is unavailable in this farm.')
      return mapSaleLine(line, 'batch', line.batch_id, source.batch_name || `${source.species} · ${source.purpose}`, 'birds')
    }
    throw new Error('A sale line does not identify a supported source.')
  })

  const customerData = customerResult.data
  if (saleResult.data.customer_id && (!isObject(customerData) || typeof customerData.name !== 'string')) {
    throw new Error('The sale customer could not be found in this farm.')
  }
  const totalAmount = readWholeAmount(totalResult.data.total_amount, 'sale total')
  const paidAmount = readWholeAmount(balanceResult.data.paid_amount, 'sale payment balance')
  const balanceAmount = readWholeAmount(balanceResult.data.balance_amount, 'sale payment balance')
  const sale: SaleRecord = {
    id: saleResult.data.id,
    farmId: saleResult.data.farm_id,
    customerId: saleResult.data.customer_id,
    customerName: isObject(customerData) && typeof customerData.name === 'string' ? customerData.name : null,
    soldOn: saleResult.data.sold_on,
    reference: saleResult.data.reference,
    notes: saleResult.data.notes,
    createdAt: saleResult.data.created_at,
    lineCount: lines.length,
    totalAmount,
    paidAmount,
    balanceAmount,
    paymentStatus: getSalePaymentStatus(totalAmount, paidAmount, balanceAmount),
  }

  return {
    ...sale,
    lines,
    payments: paymentRows.map((row) => ({
      id: row.id,
      amount: readWholeAmount(row.amount, 'payment'),
      paidOn: row.paid_on,
      method: row.method,
      reference: row.reference,
    })),
  }
}

function mapSaleLine(
  row: SaleLineRow,
  sourceType: SaleLine['sourceType'],
  sourceId: string,
  sourceLabel: string,
  unit: string | null,
): SaleLine {
  return {
    id: row.id,
    sourceType,
    sourceId,
    sourceLabel,
    unit,
    quantity: String(row.quantity),
    unitPrice: readWholeAmount(row.unit_price, 'sale line price'),
  }
}

export async function createSale(
  client: SupabaseClient,
  farmId: string,
  requestId: string,
  input: SaleInput,
) {
  const lines = input.lines.map((line) => ({
    item_id: line.sourceType === 'product' ? line.sourceId : null,
    animal_id: line.sourceType === 'animal' ? line.sourceId : null,
    batch_id: line.sourceType === 'batch' ? line.sourceId : null,
    quantity: line.quantity,
    unit_price: line.unitPrice,
  }))
  return callSalesOperation(client, 'create_sale', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_customer_id: input.customerId,
    p_sold_on: input.soldOn,
    p_reference: input.reference,
    p_notes: input.notes,
    p_lines: lines,
  })
}

export async function recordSalePayment(
  client: SupabaseClient,
  farmId: string,
  saleId: string,
  requestId: string,
  input: PaymentInput,
) {
  return callSalesOperation(client, 'record_payment', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_sale_id: saleId,
    p_purchase_id: null,
    p_expense_id: null,
    p_amount: input.amount,
    p_paid_on: input.paidOn,
    p_method: input.method || null,
    p_reference: input.reference,
  })
}

async function callSalesOperation(
  client: SupabaseClient,
  functionName: 'create_sale' | 'record_payment',
  args: Record<string, unknown>,
) {
  let result: Awaited<ReturnType<typeof client.rpc>>
  try {
    result = await client.rpc(functionName, args)
  } catch (cause) {
    throw new SalesOperationOutcomeError(
      `The operation did not receive a confirmed response. Retry the same request safely. ${getSalesErrorMessage(cause)}`,
      true,
    )
  }
  if (result.error) {
    const unknown = !isObject(result.error) || typeof result.error.code !== 'string' || result.error.code === ''
    throw new SalesOperationOutcomeError(getSalesErrorMessage(result.error), unknown)
  }
  if (typeof result.data !== 'string') {
    throw new SalesOperationOutcomeError(
      'The operation response could not be verified. Retry the same request safely.',
      true,
    )
  }
  return result.data
}

export function getSalesErrorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : isObject(error) && typeof error.message === 'string'
    ? error.message
    : ''
  const message = raw.toLocaleLowerCase()
  if (!message) return 'The sales operation could not be completed. Try again.'
  if (message.includes('not enough stock') || message.includes('balance is insufficient') || message.includes('available quantity')) {
    return 'Available stock changed before the sale was saved. Refresh sales and check current stock.'
  }
  if (message.includes('current count') || message.includes('poultry count') || message.includes('birds')) {
    return 'The current poultry count changed before the sale was saved. Refresh sales and check the batch balance.'
  }
  if (message.includes('already sold') || message.includes('animal is dead')) {
    return 'That animal is no longer available for sale. Refresh the source list and choose another.'
  }
  if (message.includes('customer') && (message.includes('not found') || message.includes('role'))) {
    return 'The selected customer is no longer eligible for sales. Refresh the page and choose another customer.'
  }
  if (message.includes('sale') && message.includes('not found')) {
    return 'This sale could not be found in your farm records.'
  }
  if (message.includes('payment') && (message.includes('balance') || message.includes('exceed'))) {
    return 'The payment exceeds the current outstanding balance. Refresh this sale and enter a lower amount.'
  }
  if (message.includes('farm is not owned') || message.includes('permission denied') || message.includes('42501')) {
    return 'Your farm access could not be verified. Refresh your session and try again.'
  }
  return raw
}
