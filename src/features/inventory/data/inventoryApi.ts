import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  InventoryAdjustmentInput,
  InventoryCategory,
  InventoryConsumptionSources,
  InventoryConsumptionInput,
  InventoryItem,
  InventoryItemHistory,
  InventoryItemInput,
  InventoryItemRecord,
  InventoryMovement,
  InventoryUnit,
} from '../model/inventoryTypes'
import { getInventoryStockStatus } from '../inventoryUtils'

const pageSize = 500
const itemColumns = 'id, farm_id, name, category, unit, reorder_level, is_active, created_at, updated_at'
const maximumQuantity = 999_999_999.999

type InventoryTable =
  | 'purchases'
  | 'sales'
  | 'inventory_items'
  | 'animals'
  | 'poultry_batches'
  | 'health_records'

export class InventoryOperationOutcomeError extends Error {
  constructor(
    message: string,
    readonly outcomeUnknown: boolean,
    readonly retrySameRequestOnly = outcomeUnknown,
  ) {
    super(message)
    this.name = 'InventoryOperationOutcomeError'
  }
}

interface InventoryItemRow {
  id: string
  farm_id: string
  name: string
  category: InventoryCategory
  unit: InventoryUnit
  reorder_level: number | string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

interface InventoryBalanceRow {
  item_id: string
  quantity_on_hand: number | string
}

interface PurchaseLineRow {
  id: string
  purchase_id: string
  quantity: number | string
}

interface PurchaseRow {
  id: string
  purchased_on: string
  reference: string | null
  created_at: string
}

interface ProductionRow {
  id: string
  quantity: number | string
  recorded_on: string
  animal_id: string | null
  batch_id: string | null
  notes: string | null
  created_at: string
}

interface ConsumptionRow {
  id: string
  quantity: number | string
  consumed_on: string
  health_record_id: string | null
  animal_id: string | null
  batch_id: string | null
  notes: string | null
  created_at: string
}

interface AdjustmentRow {
  id: string
  quantity_change: number | string
  adjusted_on: string
  reason: string
  reverses_adjustment_id: string | null
  created_at: string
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
  created_at: string
}

interface AnimalRow {
  id: string
  species: string
  tag_code: string | null
  name: string | null
}

interface BatchRow {
  id: string
  species: string
  batch_name: string | null
}

interface HealthRecordRow {
  id: string
  event_type: string
  description: string
}

interface AnimalSourceRow {
  id: string
  species: string
  tag_code: string | null
  name: string | null
}

interface BatchSourceRow {
  id: string
  species: string
  batch_name: string | null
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

function isInventoryItemRow(value: unknown): value is InventoryItemRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && typeof value.name === 'string'
    && ['feed', 'medicine', 'supplies', 'product', 'other'].includes(String(value.category))
    && ['kg', 'g', 'l', 'ml', 'unit', 'bag', 'bale', 'tray', 'dozen'].includes(String(value.unit))
    && (value.reorder_level === null || isNumeric(value.reorder_level))
    && typeof value.is_active === 'boolean'
    && typeof value.created_at === 'string'
    && typeof value.updated_at === 'string'
}

function isInventoryBalanceRow(value: unknown): value is InventoryBalanceRow {
  return isObject(value)
    && typeof value.item_id === 'string'
    && isNumeric(value.quantity_on_hand)
}

function isPurchaseLineRow(value: unknown): value is PurchaseLineRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.purchase_id === 'string'
    && isNumeric(value.quantity)
}

function isPurchaseRow(value: unknown): value is PurchaseRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.purchased_on === 'string'
    && isNullableString(value.reference)
    && typeof value.created_at === 'string'
}

function isProductionRow(value: unknown): value is ProductionRow {
  return isObject(value)
    && typeof value.id === 'string'
    && isNumeric(value.quantity)
    && typeof value.recorded_on === 'string'
    && isNullableString(value.animal_id)
    && isNullableString(value.batch_id)
    && isNullableString(value.notes)
    && typeof value.created_at === 'string'
}

function isConsumptionRow(value: unknown): value is ConsumptionRow {
  return isObject(value)
    && typeof value.id === 'string'
    && isNumeric(value.quantity)
    && typeof value.consumed_on === 'string'
    && isNullableString(value.health_record_id)
    && isNullableString(value.animal_id)
    && isNullableString(value.batch_id)
    && isNullableString(value.notes)
    && typeof value.created_at === 'string'
}

function isAdjustmentRow(value: unknown): value is AdjustmentRow {
  return isObject(value)
    && typeof value.id === 'string'
    && isNumeric(value.quantity_change)
    && typeof value.adjusted_on === 'string'
    && typeof value.reason === 'string'
    && isNullableString(value.reverses_adjustment_id)
    && typeof value.created_at === 'string'
}

function isSaleLineRow(value: unknown): value is SaleLineRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.sale_id === 'string'
    && isNumeric(value.quantity)
}

function isSaleRow(value: unknown): value is SaleRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.sold_on === 'string'
    && isNullableString(value.reference)
    && typeof value.created_at === 'string'
}

function isAnimalRow(value: unknown): value is AnimalRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.species === 'string'
    && isNullableString(value.tag_code)
    && isNullableString(value.name)
}

function isBatchRow(value: unknown): value is BatchRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.species === 'string'
    && isNullableString(value.batch_name)
}

function isHealthRecordRow(value: unknown): value is HealthRecordRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.event_type === 'string'
    && typeof value.description === 'string'
}

function isAnimalSourceRow(value: unknown): value is AnimalSourceRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.species === 'string'
    && isNullableString(value.tag_code)
    && isNullableString(value.name)
}

function isBatchSourceRow(value: unknown): value is BatchSourceRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.species === 'string'
    && isNullableString(value.batch_name)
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

function readQuantity(value: number | string, resource: string, allowNegative = false) {
  const quantity = Number(value)
  if (
    !Number.isFinite(quantity)
    || Math.abs(quantity) > maximumQuantity
    || (!allowNegative && quantity < 0)
  ) {
    throw new Error(`The ${resource} response contained an invalid quantity.`)
  }
  return Math.round(quantity * 1000) / 1000
}

function mapItem(row: InventoryItemRow, quantityOnHand: number): InventoryItem {
  const item: InventoryItem = {
    id: row.id,
    farmId: row.farm_id,
    name: row.name,
    category: row.category,
    unit: row.unit,
    reorderLevel: row.reorder_level === null ? null : readQuantity(row.reorder_level, 'reorder level'),
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    quantityOnHand,
    stockStatus: 'in-stock',
  }
  return { ...item, stockStatus: getInventoryStockStatus(item) }
}

function mapItemRecord(row: InventoryItemRow): InventoryItemRecord {
  return {
    id: row.id,
    farmId: row.farm_id,
    name: row.name,
    category: row.category,
    unit: row.unit,
    reorderLevel: row.reorder_level === null ? null : readQuantity(row.reorder_level, 'reorder level'),
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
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
  table: InventoryTable,
  columns: string,
  farmId: string,
  ids: string[],
  isRow: (row: unknown) => row is T,
  resource: string,
): Promise<T[]> {
  const rows: T[] = []
  for (const group of chunks([...new Set(ids)], 100)) {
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

export async function getInventoryItems(
  client: SupabaseClient,
  farmId: string,
): Promise<InventoryItem[]> {
  const rows = await readAllPages(
    (from, to) => client.from('inventory_items')
      .select(itemColumns)
      .eq('farm_id', farmId)
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
    isInventoryItemRow,
    'inventory item',
  )
  if (rows.length === 0) return []

  const balances = await readAllPages(
    (from, to) => client.from('inventory_balances')
      .select('item_id, quantity_on_hand')
      .eq('farm_id', farmId)
      .order('item_id', { ascending: true })
      .range(from, to),
    isInventoryBalanceRow,
    'inventory balance',
  )
  const balanceById = new Map(
    balances.map((row) => [row.item_id, readQuantity(row.quantity_on_hand, 'inventory balance')]),
  )

  return rows.map((row) => {
    const quantity = balanceById.get(row.id)
    if (quantity === undefined) {
      throw new Error('An inventory item is missing its calculated stock balance.')
    }
    return mapItem(row, quantity)
  })
}

export async function createInventoryItem(
  client: SupabaseClient,
  farmId: string,
  input: InventoryItemInput,
): Promise<InventoryItemRecord> {
  const { data, error } = await client
    .from('inventory_items')
    .insert({
      farm_id: farmId,
      name: input.name,
      category: input.category,
      unit: input.unit,
      reorder_level: input.reorderLevel,
    })
    .select(itemColumns)
    .single()

  if (error) throw error
  if (!isInventoryItemRow(data)) {
    throw new Error('The saved inventory item response did not match the expected format.')
  }
  return mapItemRecord(data)
}

export async function canChangeInventoryClassification(
  client: SupabaseClient,
  farmId: string,
  itemId: string,
): Promise<boolean> {
  const [purchase, consumption, adjustment, production, sale, health] = await Promise.all([
    client.from('purchase_lines').select('id').eq('farm_id', farmId).eq('item_id', itemId).limit(1),
    client.from('inventory_consumptions').select('id').eq('farm_id', farmId).eq('item_id', itemId).limit(1),
    client.from('inventory_adjustments').select('id').eq('farm_id', farmId).eq('item_id', itemId).limit(1),
    client.from('production_records').select('id').eq('farm_id', farmId).eq('item_id', itemId).limit(1),
    client.from('sale_lines').select('id').eq('farm_id', farmId).eq('item_id', itemId).limit(1),
    client.from('health_records').select('id').eq('farm_id', farmId).eq('medicine_item_id', itemId).limit(1),
  ])
  for (const result of [purchase, consumption, adjustment, production, sale, health]) {
    if (result.error) throw result.error
    if (!Array.isArray(result.data)) throw new Error('Inventory item history could not be verified.')
  }
  return [purchase, consumption, adjustment, production, sale, health]
    .every((result) => Array.isArray(result.data) && result.data.length === 0)
}

export async function getInventoryConsumptionSources(
  client: SupabaseClient,
  farmId: string,
): Promise<InventoryConsumptionSources> {
  const [animals, batches] = await Promise.all([
    readAllPages(
      (from, to) => client.from('animals')
        .select('id, species, tag_code, name')
        .eq('farm_id', farmId)
        .order('name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
      isAnimalSourceRow,
      'inventory animal source',
    ),
    readAllPages(
      (from, to) => client.from('poultry_batches')
        .select('id, species, batch_name')
        .eq('farm_id', farmId)
        .order('batch_name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
      isBatchSourceRow,
      'inventory poultry source',
    ),
  ])
  return {
    animals: animals.map((animal) => ({
      id: animal.id,
      label: animal.name || animal.tag_code || animal.species,
    })),
    batches: batches.map((batch) => ({
      id: batch.id,
      label: batch.batch_name || batch.species,
    })),
  }
}

export async function updateInventoryItem(
  client: SupabaseClient,
  farmId: string,
  itemId: string,
  current: InventoryItem,
  input: InventoryItemInput,
): Promise<InventoryItemRecord> {
  if (current.category !== input.category || current.unit !== input.unit) {
    const canChange = await canChangeInventoryClassification(client, farmId, itemId)
    if (!canChange) {
      throw new Error('The category and base unit are locked because transaction or health history exists.')
    }
  }

  const { data, error } = await client
    .from('inventory_items')
    .update({
      name: input.name,
      category: input.category,
      unit: input.unit,
      reorder_level: input.reorderLevel,
    })
    .eq('farm_id', farmId)
    .eq('id', itemId)
    .select(itemColumns)
    .single()

  if (error) throw error
  if (!isInventoryItemRow(data)) {
    throw new Error('The updated inventory item response did not match the expected format.')
  }
  return mapItemRecord(data)
}

export async function retireInventoryItem(
  client: SupabaseClient,
  farmId: string,
  itemId: string,
): Promise<void> {
  const { data, error } = await client
    .from('inventory_items')
    .update({ is_active: false })
    .eq('farm_id', farmId)
    .eq('id', itemId)
    .eq('is_active', true)
    .select('id, is_active')
    .single()

  if (error) throw error
  if (!isObject(data) || data.id !== itemId || data.is_active !== false) {
    throw new Error('The inventory item retirement could not be verified.')
  }
}

export async function getInventoryItemHistory(
  client: SupabaseClient,
  farmId: string,
  itemId: string,
): Promise<InventoryItemHistory> {
  const [purchaseLines, productionRows, consumptionRows, adjustmentRows, saleLines, medicineRecords] = await Promise.all([
    readAllPages(
      (from, to) => client.from('purchase_lines')
        .select('id, purchase_id, quantity')
        .eq('farm_id', farmId)
        .eq('item_id', itemId)
        .range(from, to),
      isPurchaseLineRow,
      'purchase movement history',
    ),
    readAllPages(
      (from, to) => client.from('production_records')
        .select('id, quantity, recorded_on, animal_id, batch_id, notes, created_at')
        .eq('farm_id', farmId)
        .eq('item_id', itemId)
        .range(from, to),
      isProductionRow,
      'production movement history',
    ),
    readAllPages(
      (from, to) => client.from('inventory_consumptions')
        .select('id, quantity, consumed_on, health_record_id, animal_id, batch_id, notes, created_at')
        .eq('farm_id', farmId)
        .eq('item_id', itemId)
        .range(from, to),
      isConsumptionRow,
      'consumption movement history',
    ),
    readAllPages(
      (from, to) => client.from('inventory_adjustments')
        .select('id, quantity_change, adjusted_on, reason, reverses_adjustment_id, created_at')
        .eq('farm_id', farmId)
        .eq('item_id', itemId)
        .range(from, to),
      isAdjustmentRow,
      'adjustment movement history',
    ),
    readAllPages(
      (from, to) => client.from('sale_lines')
        .select('id, sale_id, quantity')
        .eq('farm_id', farmId)
        .eq('item_id', itemId)
        .range(from, to),
      isSaleLineRow,
      'sale movement history',
    ),
    readAllPages(
      (from, to) => client.from('health_records')
        .select('id')
        .eq('farm_id', farmId)
        .eq('medicine_item_id', itemId)
        .range(from, to),
      (row): row is { id: string } => isObject(row) && typeof row.id === 'string',
      'medicine health history',
    ),
  ])

  const [purchases, sales, animals, batches, healthRecords] = await Promise.all([
    readRelatedRows(client, 'purchases', 'id, purchased_on, reference, created_at', farmId,
      purchaseLines.map((row) => row.purchase_id), isPurchaseRow, 'purchase document'),
    readRelatedRows(client, 'sales', 'id, sold_on, reference, created_at', farmId,
      saleLines.map((row) => row.sale_id), isSaleRow, 'sale document'),
    readRelatedRows(client, 'animals', 'id, species, tag_code, name', farmId,
      [...productionRows, ...consumptionRows].map((row) => row.animal_id).filter((id): id is string => Boolean(id)),
      isAnimalRow, 'linked animal'),
    readRelatedRows(client, 'poultry_batches', 'id, species, batch_name', farmId,
      [...productionRows, ...consumptionRows].map((row) => row.batch_id).filter((id): id is string => Boolean(id)),
      isBatchRow, 'linked poultry batch'),
    readRelatedRows(client, 'health_records', 'id, event_type, description', farmId,
      consumptionRows.map((row) => row.health_record_id).filter((id): id is string => Boolean(id)),
      isHealthRecordRow, 'linked health record'),
  ])

  const purchaseById = new Map(purchases.map((row) => [row.id, row]))
  const saleById = new Map(sales.map((row) => [row.id, row]))
  const animalById = new Map(animals.map((row) => [row.id, row]))
  const batchById = new Map(batches.map((row) => [row.id, row]))
  const healthById = new Map(healthRecords.map((row) => [row.id, row]))
  if (purchaseLines.some((row) => !purchaseById.has(row.purchase_id))) {
    throw new Error('Inventory history is missing a same-farm purchase receipt.')
  }
  if (saleLines.some((row) => !saleById.has(row.sale_id))) {
    throw new Error('Inventory history is missing a same-farm sale record.')
  }
  if (productionRows.some((row) => (row.animal_id && !animalById.has(row.animal_id))
    || (row.batch_id && !batchById.has(row.batch_id)))) {
    throw new Error('Inventory production history refers to an unavailable farm source.')
  }
  if (consumptionRows.some((row) => (row.animal_id && !animalById.has(row.animal_id))
    || (row.batch_id && !batchById.has(row.batch_id))
    || (row.health_record_id && !healthById.has(row.health_record_id)))) {
    throw new Error('Inventory consumption history refers to an unavailable farm source.')
  }

  const sourceFor = (animalId: string | null, batchId: string | null) => {
    if (animalId) {
      const animal = animalById.get(animalId)
      return animal ? `Animal · ${animal.name || animal.tag_code || animal.species}` : null
    }
    if (batchId) {
      const batch = batchById.get(batchId)
      return batch ? `Poultry batch · ${batch.batch_name || batch.species}` : null
    }
    return null
  }

  const movements: InventoryMovement[] = [
    ...purchaseLines.map((row): InventoryMovement => {
      const purchase = purchaseById.get(row.purchase_id)!
      return {
        id: `purchase-${row.id}`,
        itemId,
        type: 'receipt',
        date: purchase.purchased_on,
        quantityDelta: readQuantity(row.quantity, 'purchase movement'),
        sourceLabel: purchase.reference ? `Purchase receipt · ${purchase.reference}` : 'Purchase receipt',
        details: null,
        createdAt: purchase.created_at,
        reversesAdjustmentId: null,
      }
    }),
    ...productionRows.map((row): InventoryMovement => ({
      id: `production-${row.id}`,
      itemId,
      type: 'production',
      date: row.recorded_on,
      quantityDelta: readQuantity(row.quantity, 'production movement'),
      sourceLabel: ['Production', sourceFor(row.animal_id, row.batch_id)].filter(Boolean).join(' · '),
      details: row.notes,
      createdAt: row.created_at,
      reversesAdjustmentId: null,
    })),
    ...consumptionRows.map((row): InventoryMovement => {
      const healthRecord = row.health_record_id ? healthById.get(row.health_record_id) : null
      return {
        id: `consumption-${row.id}`,
        itemId,
        type: 'consumption',
        date: row.consumed_on,
        quantityDelta: -readQuantity(row.quantity, 'consumption movement'),
        sourceLabel: healthRecord
          ? `${healthRecord.event_type === 'vaccination' ? 'Vaccination' : 'Treatment'} · medicine use`
          : ['Stock use', sourceFor(row.animal_id, row.batch_id)].filter(Boolean).join(' · '),
        details: healthRecord?.description ?? row.notes,
        createdAt: row.created_at,
        reversesAdjustmentId: null,
      }
    }),
    ...adjustmentRows.map((row): InventoryMovement => ({
      id: row.id,
      itemId,
      type: 'adjustment',
      date: row.adjusted_on,
      quantityDelta: readQuantity(row.quantity_change, 'adjustment movement', true),
      sourceLabel: row.reverses_adjustment_id ? 'Adjustment reversal' : 'Stock adjustment',
      details: row.reason,
      createdAt: row.created_at,
      reversesAdjustmentId: row.reverses_adjustment_id,
    })),
    ...saleLines.map((row): InventoryMovement => {
      const sale = saleById.get(row.sale_id)!
      return {
        id: `sale-${row.id}`,
        itemId,
        type: 'sale',
        date: sale.sold_on,
        quantityDelta: -readQuantity(row.quantity, 'sale movement'),
        sourceLabel: sale.reference ? `Product sale · ${sale.reference}` : 'Product sale',
        details: null,
        createdAt: sale.created_at,
        reversesAdjustmentId: null,
      }
    }),
  ].sort((left, right) => right.date.localeCompare(left.date)
    || (right.createdAt ?? '').localeCompare(left.createdAt ?? '')
    || left.id.localeCompare(right.id))

  return {
    movements,
    hasHistory: movements.length > 0 || medicineRecords.length > 0,
  }
}

async function callInventoryOperation(
  client: SupabaseClient,
  functionName: 'record_inventory_adjustment' | 'record_inventory_consumption',
  args: Record<string, unknown>,
): Promise<string> {
  let result: Awaited<ReturnType<typeof client.rpc>>
  try {
    result = await client.rpc(functionName, args)
  } catch (cause) {
    throw new InventoryOperationOutcomeError(
      `The operation did not receive a confirmed response. Retry the same request safely. ${getInventoryErrorMessage(cause)}`,
      true,
    )
  }

  if (result.error) {
    const unknown = !isObject(result.error) || typeof result.error.code !== 'string' || result.error.code === ''
    throw new InventoryOperationOutcomeError(getInventoryErrorMessage(result.error), unknown)
  }
  if (typeof result.data !== 'string') {
    throw new InventoryOperationOutcomeError(
      'The operation response could not be verified. Retry the same request safely.',
      true,
    )
  }
  return result.data
}

export function recordInventoryAdjustment(
  client: SupabaseClient,
  farmId: string,
  itemId: string,
  requestId: string,
  input: InventoryAdjustmentInput,
) {
  return callInventoryOperation(client, 'record_inventory_adjustment', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_item_id: itemId,
    p_quantity_change: input.quantityChange,
    p_adjusted_on: input.adjustedOn,
    p_reason: input.reason,
    p_reverses_adjustment_id: input.reversesAdjustmentId,
  })
}

export function recordInventoryConsumption(
  client: SupabaseClient,
  farmId: string,
  itemId: string,
  requestId: string,
  input: InventoryConsumptionInput,
) {
  return callInventoryOperation(client, 'record_inventory_consumption', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_item_id: itemId,
    p_quantity: input.quantity,
    p_consumed_on: input.consumedOn,
    p_animal_id: input.animalId,
    p_batch_id: input.batchId,
    p_notes: input.notes,
  })
}

export function getInventoryErrorMessage(cause: unknown): string {
  const message = cause instanceof Error
    ? cause.message
    : isObject(cause) && typeof cause.message === 'string'
      ? cause.message
      : 'The inventory operation could not be completed.'

  if (/inventory_items_farm_name_lower_uq|duplicate key value.*inventory_items/i.test(message)) {
    return 'An inventory item with this name already exists. Choose a different name.'
  }
  if (/category and unit cannot change after transaction history exists|category and base unit are locked/i.test(message)) {
    return 'The category and base unit cannot change because transaction or health history exists.'
  }
  if (/inventory item can be retired only when its stock balance is zero/i.test(message)) {
    return 'This item can only be retired after its current stock reaches zero.'
  }
  if (/inventory movement would make stock negative|insufficient stock|adjustment would make stock negative/i.test(message)) {
    return 'Available stock changed while you were working. Refresh the item and enter a quantity that keeps stock at zero or above.'
  }
  if (/inactive inventory items cannot be used/i.test(message)) {
    return 'This item is retired and cannot be used for new stock movements.'
  }
  if (/reversal must use same item|already reversed|inventory_adjustments_one_reversal_uq/i.test(message)) {
    return 'This adjustment cannot be reversed again. Refresh the item history and try again.'
  }
  if (/medicine consumption requires a linked treatment or vaccination record|medicine must be active and same-farm|medicine and positive quantity must be supplied/i.test(message)) {
    return 'Medicine use must be recorded with a treatment or vaccination.'
  }
  if (/not owned|permission|row-level security|42501/i.test(message)) {
    return 'FarmPro could not verify permission to update this farm inventory. Refresh and try again.'
  }
  return message
}
