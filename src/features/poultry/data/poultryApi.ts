import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  PoultryActivityRecord,
  PoultryBatch,
  PoultryBatchEvent,
  PoultryBatchHistory,
  PoultryBatchInput,
  PoultryBatchRecord,
  PoultryEventInput,
  PoultryHealthRecord,
  PoultryPurpose,
  PoultrySpecies,
} from '../model/poultryTypes'

const pageSize = 500
const batchColumns = 'id, farm_id, species, purpose, batch_name, acquired_on, initial_count, created_at'

export class PoultryEventOutcomeError extends Error {
  constructor(message: string, readonly outcomeUnknown: boolean) {
    super(message)
    this.name = 'PoultryEventOutcomeError'
  }
}

interface BatchRow {
  id: string
  farm_id: string
  species: PoultrySpecies
  purpose: PoultryPurpose
  batch_name: string | null
  acquired_on: string
  initial_count: number
  created_at: string
}

interface BalanceRow {
  batch_id: string
  current_count: number | string
}

interface EventRow {
  id: string
  batch_id: string
  event_type: PoultryBatchEvent['eventType']
  quantity_change: number
  event_date: string
  reason: string | null
  created_at: string
}

interface HealthRow {
  id: string
  event_type: string
  recorded_on: string
  description: string
  medicine_item_id: string | null
  notes: string | null
}

interface ProductionRow {
  id: string
  item_id: string
  quantity: number | string
  recorded_on: string
}

interface ConsumptionRow {
  id: string
  item_id: string
  quantity: number | string
  consumed_on: string
}

interface SaleLineRow {
  id: string
  sale_id: string
  quantity: number | string
}

interface SaleRow {
  id: string
  sold_on: string
  reference: string | null
  customer_id: string | null
}

interface InventoryItemRow {
  id: string
  name: string
  unit: string
}

interface CustomerRow {
  id: string
  name: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isBatchRow(value: unknown): value is BatchRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && ['chicken', 'duck', 'turkey', 'other'].includes(String(value.species))
    && ['eggs', 'meat', 'breeding', 'mixed'].includes(String(value.purpose))
    && (value.batch_name === null || typeof value.batch_name === 'string')
    && typeof value.acquired_on === 'string'
    && Number.isSafeInteger(value.initial_count)
    && Number(value.initial_count) > 0
    && typeof value.created_at === 'string'
}

function isBalanceRow(value: unknown): value is BalanceRow {
  if (!isObject(value) || typeof value.batch_id !== 'string') return false
  const count = Number(value.current_count)
  return (typeof value.current_count === 'number' || typeof value.current_count === 'string')
    && Number.isSafeInteger(count)
    && count >= 0
}

function isEventRow(value: unknown): value is EventRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.batch_id === 'string'
    && ['death', 'addition', 'adjustment'].includes(String(value.event_type))
    && Number.isSafeInteger(value.quantity_change)
    && Number(value.quantity_change) !== 0
    && typeof value.event_date === 'string'
    && (value.reason === null || typeof value.reason === 'string')
    && typeof value.created_at === 'string'
}

function isHealthRow(value: unknown): value is HealthRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.event_type === 'string'
    && typeof value.recorded_on === 'string'
    && typeof value.description === 'string'
    && (value.medicine_item_id === null || typeof value.medicine_item_id === 'string')
    && (value.notes === null || typeof value.notes === 'string')
}

function isNumeric(value: unknown): value is number | string {
  return (typeof value === 'number' && Number.isFinite(value))
    || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
}

function isProductionRow(value: unknown): value is ProductionRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.item_id === 'string'
    && isNumeric(value.quantity)
    && typeof value.recorded_on === 'string'
}

function isConsumptionRow(value: unknown): value is ConsumptionRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.item_id === 'string'
    && isNumeric(value.quantity)
    && typeof value.consumed_on === 'string'
}

function isSaleLineRow(value: unknown): value is SaleLineRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.sale_id === 'string'
    && isNumeric(value.quantity)
    && Number.isSafeInteger(Number(value.quantity))
}

function isSaleRow(value: unknown): value is SaleRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.sold_on === 'string'
    && (value.reference === null || typeof value.reference === 'string')
    && (value.customer_id === null || typeof value.customer_id === 'string')
}

function isInventoryItemRow(value: unknown): value is InventoryItemRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.unit === 'string'
}

function isCustomerRow(value: unknown): value is CustomerRow {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string'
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
  const records: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await loadPage(from, from + pageSize - 1)
    if (error) throw error
    const page = requireRows(data, isRow, resource)
    records.push(...page)
    if (page.length < pageSize) return records
  }
}

function mapBatch(row: BatchRow): PoultryBatchRecord {
  return {
    id: row.id,
    farmId: row.farm_id,
    species: row.species,
    purpose: row.purpose,
    batchName: row.batch_name,
    acquiredOn: row.acquired_on,
    initialCount: row.initial_count,
    createdAt: row.created_at,
  }
}

function readQuantity(value: number | string, resource: string) {
  const quantity = Number(value)
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error(`The ${resource} response contained an invalid quantity.`)
  }
  return quantity
}

function chunks<T>(values: T[], size: number) {
  const result: T[][] = []
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size))
  }
  return result
}

async function readRelatedRows<T>(
  client: SupabaseClient,
  table: 'sales' | 'inventory_items' | 'counterparties',
  columns: string,
  farmId: string,
  ids: string[],
  isRow: (row: unknown) => row is T,
  resource: string,
): Promise<T[]> {
  const rows: T[] = []
  for (const group of chunks(ids, 100)) {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .eq('farm_id', farmId)
      .in('id', group)
    if (error) throw error
    rows.push(...requireRows(data, isRow, resource))
  }
  return rows
}

export async function getPoultryBatches(
  client: SupabaseClient,
  farmId: string,
): Promise<PoultryBatch[]> {
  const rows = await readAllPages(
    (from, to) => client.from('poultry_batches')
      .select(batchColumns)
      .eq('farm_id', farmId)
      .order('acquired_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to),
    isBatchRow,
    'poultry batch',
  )

  if (rows.length === 0) return []

  const balances = await readAllPages(
    (from, to) => client.from('poultry_batch_balances')
      .select('batch_id, current_count')
      .eq('farm_id', farmId)
      .order('batch_id', { ascending: true })
      .range(from, to),
    isBalanceRow,
    'poultry batch balance',
  )
  const countByBatchId = new Map(balances.map((row) => [row.batch_id, Number(row.current_count)]))

  return rows.map((row) => {
    const currentCount = countByBatchId.get(row.id)
    if (currentCount === undefined) {
      throw new Error('A poultry batch is missing its calculated bird count.')
    }
    return { ...mapBatch(row), currentCount }
  })
}

export async function createPoultryBatch(
  client: SupabaseClient,
  farmId: string,
  input: PoultryBatchInput,
): Promise<PoultryBatchRecord> {
  const { data, error } = await client
    .from('poultry_batches')
    .insert({
      farm_id: farmId,
      species: input.species,
      purpose: input.purpose,
      batch_name: input.batchName,
      acquired_on: input.acquiredOn,
      initial_count: input.initialCount,
    })
    .select(batchColumns)
    .single()

  if (error) throw error
  if (!isBatchRow(data)) throw new Error('The saved poultry batch response did not match the expected format.')
  return mapBatch(data)
}

export async function updatePoultryBatch(
  client: SupabaseClient,
  farmId: string,
  batchId: string,
  input: PoultryBatchInput,
  initialCountEditable: boolean,
): Promise<PoultryBatchRecord> {
  const updates = {
    species: input.species,
    purpose: input.purpose,
    batch_name: input.batchName,
    acquired_on: input.acquiredOn,
    ...(initialCountEditable ? { initial_count: input.initialCount } : {}),
  }
  const { data, error } = await client
    .from('poultry_batches')
    .update(updates)
    .eq('farm_id', farmId)
    .eq('id', batchId)
    .select(batchColumns)
    .single()

  if (error) throw error
  if (!isBatchRow(data)) throw new Error('The updated poultry batch response did not match the expected format.')
  return mapBatch(data)
}

export async function canChangeInitialCount(
  client: SupabaseClient,
  farmId: string,
  batchId: string,
): Promise<boolean> {
  const [eventResult, saleResult] = await Promise.all([
    client.from('poultry_batch_events')
      .select('id')
      .eq('farm_id', farmId)
      .eq('batch_id', batchId)
      .limit(1),
    client.from('sale_lines')
      .select('id')
      .eq('farm_id', farmId)
      .eq('batch_id', batchId)
      .limit(1),
  ])
  if (eventResult.error) throw eventResult.error
  if (saleResult.error) throw saleResult.error
  if (!Array.isArray(eventResult.data) || !Array.isArray(saleResult.data)) {
    throw new Error('Poultry batch history could not be verified.')
  }
  return eventResult.data.length === 0 && saleResult.data.length === 0
}

export async function recordPoultryEvent(
  client: SupabaseClient,
  farmId: string,
  batchId: string,
  requestId: string,
  input: PoultryEventInput,
): Promise<string> {
  let result: Awaited<ReturnType<typeof client.rpc>>
  try {
    result = await client.rpc('record_poultry_event', {
      p_farm_id: farmId,
      p_request_id: requestId,
      p_batch_id: batchId,
      p_event_type: input.eventType,
      p_quantity_change: input.quantityChange,
      p_event_date: input.eventDate,
      p_reason: input.reason,
    })
  } catch (cause) {
    throw new PoultryEventOutcomeError(
      `The event request did not receive a confirmed response. Retry the same event safely. ${getPoultryErrorMessage(cause)}`,
      true,
    )
  }

  const { data, error } = result
  if (error) {
    const outcomeUnknown = !isObject(error) || typeof error.code !== 'string' || error.code === ''
    throw new PoultryEventOutcomeError(getPoultryErrorMessage(error), outcomeUnknown)
  }
  if (typeof data !== 'string') {
    throw new PoultryEventOutcomeError('The event response could not be verified. Retry the same event safely.', true)
  }
  return data
}

export async function getPoultryBatchHistory(
  client: SupabaseClient,
  farmId: string,
  batchId: string,
): Promise<PoultryBatchHistory> {
  const [eventRows, healthRows, productionRows, consumptionRows, saleLines] = await Promise.all([
    readAllPages(
      (from, to) => client.from('poultry_batch_events')
        .select('id, batch_id, event_type, quantity_change, event_date, reason, created_at')
        .eq('farm_id', farmId)
        .eq('batch_id', batchId)
        .order('event_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, to),
      isEventRow,
      'poultry event history',
    ),
    readAllPages(
      (from, to) => client.from('health_records')
        .select('id, event_type, recorded_on, description, medicine_item_id, notes')
        .eq('farm_id', farmId)
        .eq('batch_id', batchId)
        .order('recorded_on', { ascending: false })
        .range(from, to),
      isHealthRow,
      'poultry health history',
    ),
    readAllPages(
      (from, to) => client.from('production_records')
        .select('id, item_id, quantity, recorded_on')
        .eq('farm_id', farmId)
        .eq('batch_id', batchId)
        .order('recorded_on', { ascending: false })
        .range(from, to),
      isProductionRow,
      'poultry production history',
    ),
    readAllPages(
      (from, to) => client.from('inventory_consumptions')
        .select('id, item_id, quantity, consumed_on')
        .eq('farm_id', farmId)
        .eq('batch_id', batchId)
        .order('consumed_on', { ascending: false })
        .range(from, to),
      isConsumptionRow,
      'poultry inventory history',
    ),
    readAllPages(
      (from, to) => client.from('sale_lines')
        .select('id, sale_id, quantity')
        .eq('farm_id', farmId)
        .eq('batch_id', batchId)
        .order('sale_id', { ascending: false })
        .range(from, to),
      isSaleLineRow,
      'poultry sales history',
    ),
  ])

  const sales = await readRelatedRows(
    client,
    'sales',
    'id, sold_on, reference, customer_id',
    farmId,
    [...new Set(saleLines.map((line) => line.sale_id))],
    isSaleRow,
    'sale document',
  )
  const itemIds = [...new Set([
    ...healthRows.map((row) => row.medicine_item_id),
    ...productionRows.map((row) => row.item_id),
    ...consumptionRows.map((row) => row.item_id),
  ].filter((id): id is string => Boolean(id)))]
  const items = await readRelatedRows(
    client,
    'inventory_items',
    'id, name, unit',
    farmId,
    itemIds,
    isInventoryItemRow,
    'inventory item',
  )
  const customerIds = [...new Set(sales.map((sale) => sale.customer_id).filter((id): id is string => Boolean(id)))]
  const customers = await readRelatedRows(
    client,
    'counterparties',
    'id, name',
    farmId,
    customerIds,
    isCustomerRow,
    'customer',
  )

  const itemById = new Map(items.map((item) => [item.id, item]))
  const saleById = new Map(sales.map((sale) => [sale.id, sale]))
  const customerById = new Map(customers.map((customer) => [customer.id, customer.name]))
  if (itemIds.some((id) => !itemById.has(id))) {
    throw new Error('Poultry history refers to an unavailable farm inventory item.')
  }
  if (saleLines.some((line) => !saleById.has(line.sale_id))) {
    throw new Error('Poultry sale history is missing its sale document.')
  }
  if (sales.some((sale) => sale.customer_id && !customerById.has(sale.customer_id))) {
    throw new Error('Poultry sale history refers to an unavailable farm customer.')
  }

  const events: PoultryBatchEvent[] = eventRows.map((row) => ({
    id: row.id,
    batchId: row.batch_id,
    eventType: row.event_type,
    quantityChange: row.quantity_change,
    eventDate: row.event_date,
    reason: row.reason,
    createdAt: row.created_at,
  }))
  const health: PoultryHealthRecord[] = healthRows.map((row) => ({
    id: row.id,
    eventType: row.event_type,
    recordedOn: row.recorded_on,
    description: row.description,
    medicineName: row.medicine_item_id ? itemById.get(row.medicine_item_id)?.name ?? null : null,
    notes: row.notes,
  }))
  const activity: PoultryActivityRecord[] = [
    ...productionRows.map((row) => {
      const item = itemById.get(row.item_id)
      return {
        id: `production-${row.id}`,
        type: 'production' as const,
        date: row.recorded_on,
        title: `Production recorded${item ? ` · ${item.name}` : ''}`,
        detail: `${readQuantity(row.quantity, 'poultry production')} ${item?.unit ?? 'units'}`,
      }
    }),
    ...consumptionRows.map((row) => {
      const item = itemById.get(row.item_id)
      return {
        id: `consumption-${row.id}`,
        type: 'consumption' as const,
        date: row.consumed_on,
        title: item ? `${item.name} used` : 'Inventory used',
        detail: `${readQuantity(row.quantity, 'poultry inventory')} ${item?.unit ?? 'units'}`,
      }
    }),
    ...saleLines.map((line) => {
      const sale = saleById.get(line.sale_id)
      const customer = sale?.customer_id ? customerById.get(sale.customer_id) : null
      const reference = [sale?.reference, customer].filter(Boolean).join(' · ')
      return {
        id: `sale-${line.id}`,
        type: 'sale' as const,
        date: sale?.sold_on ?? '',
        title: `${readQuantity(line.quantity, 'poultry sale')} birds sold`,
        detail: reference || 'Sale recorded',
      }
    }),
  ].sort((left, right) => right.date.localeCompare(left.date))

  return {
    events,
    health,
    activity,
    hasInitialCountHistory: events.length > 0 || saleLines.length > 0,
  }
}

export function getPoultryErrorMessage(cause: unknown): string {
  const message = cause instanceof Error
    ? cause.message
    : isObject(cause) && typeof cause.message === 'string'
      ? cause.message
      : 'The poultry record could not be saved.'

  if (/initial_count cannot change after/i.test(message)) {
    return 'The starting count is locked because this batch has event or sale history. Record a reasoned adjustment instead.'
  }
  if (/would make (the )?current bird count negative|would make poultry batch count negative/i.test(message)) {
    return 'The count changed while you were working. Refresh the batch and enter a change that keeps the count at zero or above.'
  }
  if (/adjustments require a reason|adjustment reason/i.test(message)) {
    return 'Enter a reason for this count adjustment.'
  }
  if (/acquisition date cannot be in the future/i.test(message)) {
    return 'The acquisition date cannot be in the future.'
  }
  if (/not owned|permission|row-level security|42501/i.test(message)) {
    return 'FarmPro could not verify permission to update this batch. Refresh and try again.'
  }
  return message
}
