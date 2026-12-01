import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  ActivityHistoryRecord,
  Animal,
  AnimalHistory,
  AnimalInput,
  AnimalStatus,
  BreedingHistoryRecord,
  HealthHistoryRecord,
  LivestockSpecies,
} from '../model/livestockTypes'

const animalColumns = 'id, farm_id, species, tag_code, name, sex, birth_date, acquired_on, dam_id, sire_id, created_at, updated_at'
const queryPageSize = 500

interface AnimalRow {
  id: string
  farm_id: string
  species: LivestockSpecies
  tag_code: string | null
  name: string | null
  sex: Animal['sex']
  birth_date: string | null
  acquired_on: string
  dam_id: string | null
  sire_id: string | null
  created_at: string
  updated_at: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isAnimalRow(value: unknown): value is AnimalRow {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.farm_id === 'string'
    && typeof value.species === 'string'
    && typeof value.acquired_on === 'string'
    && typeof value.created_at === 'string'
    && typeof value.updated_at === 'string'
    && (value.tag_code === null || typeof value.tag_code === 'string')
    && (value.name === null || typeof value.name === 'string')
    && (value.sex === null || ['female', 'male', 'unknown'].includes(String(value.sex)))
    && (value.birth_date === null || typeof value.birth_date === 'string')
    && (value.dam_id === null || typeof value.dam_id === 'string')
    && (value.sire_id === null || typeof value.sire_id === 'string')
    && ['pig', 'cattle', 'goat', 'sheep', 'other'].includes(String(value.species))
}

function mapAnimal(row: AnimalRow, status: AnimalStatus = 'active'): Animal {
  return {
    id: row.id,
    farmId: row.farm_id,
    species: row.species,
    tagCode: row.tag_code,
    name: row.name,
    sex: row.sex,
    birthDate: row.birth_date,
    acquiredOn: row.acquired_on,
    damId: row.dam_id,
    sireId: row.sire_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status,
  }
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

export async function getAnimals(client: SupabaseClient, farmId: string): Promise<Animal[]> {
  const rows: AnimalRow[] = []
  for (let offset = 0; ; offset += queryPageSize) {
    const { data, error } = await client
      .from('animals')
      .select(animalColumns)
      .eq('farm_id', farmId)
      .order('acquired_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + queryPageSize - 1)

    if (error) throw error
    const page = requireRows(data, isAnimalRow, 'animal')
    rows.push(...page)
    if (page.length < queryPageSize) break
  }

  if (rows.length === 0) return []

  const statuses: { animal_id: string; status: AnimalStatus }[] = []
  for (let offset = 0; ; offset += queryPageSize) {
    const { data, error } = await client
      .from('animal_status')
      .select('animal_id, status')
      .eq('farm_id', farmId)
      .order('animal_id', { ascending: true })
      .range(offset, offset + queryPageSize - 1)

    if (error) throw error
    const page = requireRows(
      data,
      (row): row is { animal_id: string; status: AnimalStatus } => (
        isObject(row)
        && typeof row.animal_id === 'string'
        && ['active', 'sold', 'dead'].includes(String(row.status))
      ),
      'animal status',
    )
    statuses.push(...page)
    if (page.length < queryPageSize) break
  }

  const statusById = new Map(statuses.map((row) => [row.animal_id, row.status]))

  return rows.map((row) => {
    const status = statusById.get(row.id)
    if (!status) throw new Error('An animal is missing its calculated status.')
    return mapAnimal(row, status)
  })
}

export async function createAnimal(
  client: SupabaseClient,
  farmId: string,
  input: AnimalInput,
): Promise<Animal> {
  const { data, error } = await client
    .from('animals')
    .insert({
      farm_id: farmId,
      species: input.species,
      tag_code: input.tagCode,
      name: input.name,
      sex: input.sex,
      birth_date: input.birthDate,
      acquired_on: input.acquiredOn,
      dam_id: input.damId,
      sire_id: input.sireId,
    })
    .select(animalColumns)
    .single()

  if (error) throw error
  if (!isAnimalRow(data)) throw new Error('The saved animal response did not match the expected format.')
  return mapAnimal(data)
}

export async function updateAnimal(
  client: SupabaseClient,
  farmId: string,
  animalId: string,
  input: AnimalInput,
  currentStatus: AnimalStatus,
): Promise<Animal> {
  const { data, error } = await client
    .from('animals')
    .update({
      species: input.species,
      tag_code: input.tagCode,
      name: input.name,
      sex: input.sex,
      birth_date: input.birthDate,
      acquired_on: input.acquiredOn,
      dam_id: input.damId,
      sire_id: input.sireId,
    })
    .eq('farm_id', farmId)
    .eq('id', animalId)
    .select(animalColumns)
    .single()

  if (error) throw error
  if (!isAnimalRow(data)) throw new Error('The updated animal response did not match the expected format.')
  return mapAnimal(data, currentStatus)
}

export async function recordAnimalDeath(
  client: SupabaseClient,
  farmId: string,
  animalId: string,
  requestId: string,
  recordedOn: string,
  description: string,
): Promise<void> {
  const { data, error } = await client.rpc('record_health_event', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_animal_id: animalId,
    p_batch_id: null,
    p_event_type: 'death',
    p_recorded_on: recordedOn,
    p_description: description,
    p_medicine_item_id: null,
    p_quantity: null,
    p_notes: null,
  })

  if (error) throw error
  if (typeof data !== 'string') throw new Error('The death record response did not match the expected format.')
}

interface HealthRow {
  id: string
  event_type: string
  recorded_on: string
  description: string
  medicine_item_id: string | null
  notes: string | null
}

interface BreedingRow {
  id: string
  dam_id: string
  sire_id: string | null
  event_type: string
  event_date: string
  result: string | null
  expected_due_date: string | null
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
  unit_price: number | string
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

interface CounterpartyRow {
  id: string
  name: string
}

function rowHas(value: unknown, fields: string[]): value is Record<string, unknown> {
  return isObject(value) && fields.every((field) => field in value)
}

function isHealthRow(value: unknown): value is HealthRow {
  return rowHas(value, ['id', 'event_type', 'recorded_on', 'description', 'medicine_item_id', 'notes'])
    && typeof value.id === 'string'
    && typeof value.event_type === 'string'
    && typeof value.recorded_on === 'string'
    && typeof value.description === 'string'
    && (value.medicine_item_id === null || typeof value.medicine_item_id === 'string')
    && (value.notes === null || typeof value.notes === 'string')
}

function isBreedingRow(value: unknown): value is BreedingRow {
  return rowHas(value, ['id', 'dam_id', 'sire_id', 'event_type', 'event_date', 'result', 'expected_due_date', 'notes'])
    && typeof value.id === 'string'
    && typeof value.dam_id === 'string'
    && (value.sire_id === null || typeof value.sire_id === 'string')
    && typeof value.event_type === 'string'
    && typeof value.event_date === 'string'
    && (value.result === null || typeof value.result === 'string')
    && (value.expected_due_date === null || typeof value.expected_due_date === 'string')
    && (value.notes === null || typeof value.notes === 'string')
}

function isNumeric(value: unknown): value is number | string {
  return (typeof value === 'number' && Number.isFinite(value))
    || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
}

function isProductionRow(value: unknown): value is ProductionRow {
  return rowHas(value, ['id', 'item_id', 'quantity', 'recorded_on'])
    && typeof value.id === 'string'
    && typeof value.item_id === 'string'
    && isNumeric(value.quantity)
    && typeof value.recorded_on === 'string'
}

function isConsumptionRow(value: unknown): value is ConsumptionRow {
  return rowHas(value, ['id', 'item_id', 'quantity', 'consumed_on'])
    && typeof value.id === 'string'
    && typeof value.item_id === 'string'
    && isNumeric(value.quantity)
    && typeof value.consumed_on === 'string'
}

function isSaleLineRow(value: unknown): value is SaleLineRow {
  return rowHas(value, ['id', 'sale_id', 'quantity', 'unit_price'])
    && typeof value.id === 'string'
    && typeof value.sale_id === 'string'
    && isNumeric(value.quantity)
    && isNumeric(value.unit_price)
}

function isSaleRow(value: unknown): value is SaleRow {
  return rowHas(value, ['id', 'sold_on', 'reference', 'customer_id'])
    && typeof value.id === 'string'
    && typeof value.sold_on === 'string'
    && (value.reference === null || typeof value.reference === 'string')
    && (value.customer_id === null || typeof value.customer_id === 'string')
}

function isInventoryItemRow(value: unknown): value is InventoryItemRow {
  return rowHas(value, ['id', 'name', 'unit'])
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.unit === 'string'
}

function isCounterpartyRow(value: unknown): value is CounterpartyRow {
  return rowHas(value, ['id', 'name'])
    && typeof value.id === 'string'
    && typeof value.name === 'string'
}

export async function getAnimalHistory(
  client: SupabaseClient,
  farmId: string,
  animal: Animal,
  animals: Animal[],
): Promise<AnimalHistory> {
  const [healthResult, breedingResult, productionResult, consumptionResult, saleLineResult] = await Promise.all([
    client.from('health_records')
      .select('id, event_type, recorded_on, description, medicine_item_id, notes')
      .eq('farm_id', farmId).eq('animal_id', animal.id).order('recorded_on', { ascending: false }),
    client.from('breeding_events')
      .select('id, dam_id, sire_id, event_type, event_date, result, expected_due_date, notes')
      .eq('farm_id', farmId).or(`dam_id.eq.${animal.id},sire_id.eq.${animal.id}`)
      .order('event_date', { ascending: false }),
    client.from('production_records')
      .select('id, item_id, quantity, recorded_on')
      .eq('farm_id', farmId).eq('animal_id', animal.id).order('recorded_on', { ascending: false }),
    client.from('inventory_consumptions')
      .select('id, item_id, quantity, consumed_on')
      .eq('farm_id', farmId).eq('animal_id', animal.id).order('consumed_on', { ascending: false }),
    client.from('sale_lines')
      .select('id, sale_id, quantity, unit_price')
      .eq('farm_id', farmId).eq('animal_id', animal.id),
  ])

  if (healthResult.error) throw healthResult.error
  if (breedingResult.error) throw breedingResult.error
  if (productionResult.error) throw productionResult.error
  if (consumptionResult.error) throw consumptionResult.error
  if (saleLineResult.error) throw saleLineResult.error

  const healthRows = requireRows(healthResult.data, isHealthRow, 'health history')
  const breedingRows = requireRows(breedingResult.data, isBreedingRow, 'breeding history')
  const productionRows = requireRows(productionResult.data, isProductionRow, 'production history')
  const consumptionRows = requireRows(consumptionResult.data, isConsumptionRow, 'medicine history')
  const saleLines = requireRows(saleLineResult.data, isSaleLineRow, 'sale history')
  const saleIds = [...new Set(saleLines.map((line) => line.sale_id))]

  const salesResult = saleIds.length
    ? await client.from('sales')
      .select('id, sold_on, reference, customer_id')
      .eq('farm_id', farmId).in('id', saleIds)
    : { data: [], error: null }

  if (salesResult.error) throw salesResult.error
  const sales = requireRows(salesResult.data, isSaleRow, 'sale document')
  const itemIds = [...new Set([
    ...healthRows.map((row) => row.medicine_item_id),
    ...productionRows.map((row) => row.item_id),
    ...consumptionRows.map((row) => row.item_id),
  ].filter((id): id is string => Boolean(id)))]
  const customerIds = [...new Set(sales.map((sale) => sale.customer_id).filter((id): id is string => Boolean(id)))]

  const [itemsResult, counterpartiesResult] = await Promise.all([
    itemIds.length
      ? client.from('inventory_items').select('id, name, unit').eq('farm_id', farmId).in('id', itemIds)
      : Promise.resolve({ data: [], error: null }),
    customerIds.length
      ? client.from('counterparties').select('id, name').eq('farm_id', farmId).in('id', customerIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (itemsResult.error) throw itemsResult.error
  if (counterpartiesResult.error) throw counterpartiesResult.error

  const items = requireRows(itemsResult.data, isInventoryItemRow, 'inventory item')
  const counterparties = requireRows(counterpartiesResult.data, isCounterpartyRow, 'customer')
  const itemById = new Map(items.map((item) => [item.id, item]))
  const saleById = new Map(sales.map((sale) => [sale.id, sale]))
  const customerById = new Map(counterparties.map((customer) => [customer.id, customer.name]))
  const animalById = new Map(animals.map((entry) => [entry.id, entry]))

  if (itemIds.some((id) => !itemById.has(id))) {
    throw new Error('An animal history record refers to an unavailable farm inventory item.')
  }
  if (saleLines.some((line) => !saleById.has(line.sale_id))) {
    throw new Error('An animal sale history record is missing its sale document.')
  }
  if (sales.some((sale) => sale.customer_id && !customerById.has(sale.customer_id))) {
    throw new Error('An animal sale history record refers to an unavailable farm customer.')
  }

  const health: HealthHistoryRecord[] = healthRows.map((row) => ({
    id: row.id,
    eventType: row.event_type,
    recordedOn: row.recorded_on,
    description: row.description,
    medicineName: row.medicine_item_id ? itemById.get(row.medicine_item_id)?.name ?? null : null,
    notes: row.notes,
  }))

  const breeding: BreedingHistoryRecord[] = breedingRows.map((row) => {
    const isDam = row.dam_id === animal.id
    const otherParentId = isDam ? row.sire_id : row.dam_id
    const otherParent = otherParentId ? animalById.get(otherParentId) : undefined
    return {
      id: row.id,
      eventType: row.event_type,
      eventDate: row.event_date,
      role: isDam ? 'dam' : 'sire',
      otherParent: otherParent ? otherParent.name || otherParent.tagCode || otherParent.species : null,
      result: row.result,
      expectedDueDate: row.expected_due_date,
      notes: row.notes,
    }
  })

  const activity: ActivityHistoryRecord[] = [
    ...productionRows.map((row) => {
      const item = itemById.get(row.item_id)
      return {
        id: `production-${row.id}`,
        type: 'production' as const,
        date: row.recorded_on,
        title: `Production recorded${item ? ` · ${item.name}` : ''}`,
        detail: `${Number(row.quantity)} ${item?.unit ?? 'units'}`,
      }
    }),
    ...consumptionRows.map((row) => {
      const item = itemById.get(row.item_id)
      return {
        id: `consumption-${row.id}`,
        type: 'medicine' as const,
        date: row.consumed_on,
        title: item ? `${item.name} used` : 'Inventory used',
        detail: `${Number(row.quantity)} ${item?.unit ?? 'units'}`,
      }
    }),
    ...saleLines.map((line) => {
      const sale = saleById.get(line.sale_id)
      const customer = sale?.customer_id ? customerById.get(sale.customer_id) : null
      return {
        id: `sale-${line.id}`,
        type: 'sale' as const,
        date: sale?.sold_on ?? '',
        title: 'Animal sale recorded',
        detail: [sale?.reference, customer].filter(Boolean).join(' · ') || 'Sale record',
        amount: line.unit_price,
      }
    }),
  ].sort((left, right) => right.date.localeCompare(left.date))

  return { health, breeding, activity }
}

export function getLivestockErrorMessage(cause: unknown): string {
  const message = cause instanceof Error
    ? cause.message
    : isObject(cause) && typeof cause.message === 'string'
      ? cause.message
      : 'The animal record could not be saved.'

  if (/animals_farm_tag_code_lower_uq|duplicate key/i.test(message)) {
    return 'That tag is already in use on this farm. Enter a different tag or edit the existing animal.'
  }
  if (/acquisition date cannot be in the future/i.test(message)) {
    return 'The acquisition date cannot be in the future.'
  }
  if (/parentage cannot contain a cycle/i.test(message)) {
    return 'This parent selection would create a family-tree cycle. Choose different parents.'
  }
  if (/sold or dead animal cannot receive another terminal event/i.test(message)) {
    return 'This animal is already sold or recorded as deceased.'
  }
  if (/not owned|permission|row-level security|42501/i.test(message)) {
    return 'FarmPro could not verify permission to update this record. Refresh and try again.'
  }
  return message
}
