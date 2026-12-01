import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  BreedingEvent,
  BreedingEventInput,
  Counterparty,
  CounterpartyInput,
  ExpenseInput,
  ExpensePayment,
  ExpensePaymentInput,
  ExpenseRecord,
  FarmTask,
  FarmTaskInput,
  HealthEventInput,
  HealthRecord,
  ProductionInput,
  ProductionRecord,
  ReportData,
  WorkflowAnimalOption,
  WorkflowBatchOption,
  WorkflowData,
  WorkflowItemOption,
  WorkflowSection,
} from './workflowTypes'
import { emptyWorkflowData } from './workflowTypes'

const pageSize = 500
type Row = Record<string, unknown>

function isObject(value: unknown): value is Row {
  return typeof value === 'object' && value !== null
}

function requireRows(value: unknown, resource: string): Row[] {
  if (!Array.isArray(value) || !value.every(isObject)) {
    throw new Error(`The ${resource} response did not match the expected format.`)
  }
  return value
}

function text(value: unknown, field: string, resource: string): string {
  if (typeof value !== 'string') throw new Error(`The ${resource} response is missing ${field}.`)
  return value
}

function nullableText(value: unknown, field: string, resource: string): string | null {
  if (value !== null && typeof value !== 'string') throw new Error(`The ${resource} response has an invalid ${field}.`)
  return value
}

function numeric(value: unknown, field: string, resource: string): string {
  if ((typeof value !== 'number' && typeof value !== 'string') || !Number.isFinite(Number(value))) {
    throw new Error(`The ${resource} response has an invalid ${field}.`)
  }
  return String(value)
}

function validEnum<T extends string>(value: unknown, values: readonly T[], field: string, resource: string): T {
  const match = values.find((entry) => entry === value)
  if (!match) {
    throw new Error(`The ${resource} response has an unsupported ${field}.`)
  }
  return match
}

async function readFarmRows(
  client: SupabaseClient,
  table: string,
  columns: string,
  farmId: string,
  orderBy: string | readonly string[],
): Promise<Row[]> {
  const rows: Row[] = []
  const hasId = columns.split(',').some((column) => column.trim() === 'id')
  const orderFields = typeof orderBy === 'string' ? [orderBy] : [...orderBy]
  if (hasId && !orderFields.includes('id')) orderFields.push('id')
  for (let from = 0; ; from += pageSize) {
    let query = client.from(table).select(columns).eq('farm_id', farmId)
    for (const field of orderFields) query = query.order(field, { ascending: true })
    const { data, error } = await query.range(from, from + pageSize - 1)
    if (error) throw error
    const page = requireRows(data, table)
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

function animalOption(row: Row): WorkflowAnimalOption {
  const name = nullableText(row.name, 'name', 'animal')
  const tag = nullableText(row.tag_code, 'tag code', 'animal')
  const species = text(row.species, 'species', 'animal')
  return {
    id: text(row.id, 'id', 'animal'),
    label: name || tag || species,
    species,
    sex: row.sex === null ? null : validEnum(row.sex, ['female', 'male', 'unknown'] as const, 'sex', 'animal'),
    status: validEnum(row.status, ['active', 'sold', 'dead'] as const, 'status', 'animal'),
  }
}

function batchOption(row: Row): WorkflowBatchOption {
  const species = text(row.species, 'species', 'poultry batch')
  return {
    id: text(row.id, 'id', 'poultry batch'),
    label: nullableText(row.batch_name, 'batch name', 'poultry batch') || `${species} · ${text(row.purpose, 'purpose', 'poultry batch')}`,
    species,
    purpose: text(row.purpose, 'purpose', 'poultry batch'),
    currentCount: Number(numeric(row.current_count, 'current count', 'poultry balance')),
  }
}

function itemOption(row: Row): WorkflowItemOption {
  return {
    id: text(row.id, 'id', 'inventory item'),
    name: text(row.name, 'name', 'inventory item'),
    category: text(row.category, 'category', 'inventory item'),
    unit: text(row.unit, 'unit', 'inventory item'),
    quantityOnHand: Number(numeric(row.quantity_on_hand, 'quantity on hand', 'inventory balance')),
    isActive: row.is_active === true,
  }
}

async function getSourceOptions(client: SupabaseClient, farmId: string) {
  const [animalRows, statusRows, batchRows, balanceRows, itemRows, inventoryRows] = await Promise.all([
    readFarmRows(client, 'animals', 'id, name, tag_code, species, sex', farmId, 'id'),
    readFarmRows(client, 'animal_status', 'animal_id, status', farmId, 'animal_id'),
    readFarmRows(client, 'poultry_batches', 'id, species, purpose, batch_name', farmId, 'id'),
    readFarmRows(client, 'poultry_batch_balances', 'batch_id, current_count', farmId, 'batch_id'),
    readFarmRows(client, 'inventory_items', 'id, name, category, unit, is_active', farmId, 'name'),
    readFarmRows(client, 'inventory_balances', 'item_id, quantity_on_hand', farmId, 'item_id'),
  ])
  const statusById = new Map(statusRows.map((row) => [text(row.animal_id, 'animal id', 'animal status'), row.status]))
  const balanceByBatchId = new Map(balanceRows.map((row) => [text(row.batch_id, 'batch id', 'poultry balance'), row.current_count]))
  const balanceByItemId = new Map(inventoryRows.map((row) => [text(row.item_id, 'item id', 'inventory balance'), row.quantity_on_hand]))
  const animals = animalRows.map((row) => animalOption({ ...row, status: statusById.get(text(row.id, 'id', 'animal')) }))
  const batches = batchRows.map((row) => batchOption({
    ...row,
    current_count: balanceByBatchId.get(text(row.id, 'id', 'poultry batch')),
  }))
  const items = itemRows.map((row) => itemOption({
    ...row,
    quantity_on_hand: balanceByItemId.get(text(row.id, 'id', 'inventory item')),
  }))
  return { animals, batches, items }
}

function mapCounterparty(row: Row): Counterparty {
  return {
    id: text(row.id, 'id', 'counterparty'),
    farmId: text(row.farm_id, 'farm id', 'counterparty'),
    role: validEnum(row.role, ['customer', 'supplier', 'both'] as const, 'role', 'counterparty'),
    name: text(row.name, 'name', 'counterparty'),
    phone: nullableText(row.phone, 'phone', 'counterparty'),
    email: nullableText(row.email, 'email', 'counterparty'),
    address: nullableText(row.address, 'address', 'counterparty'),
  }
}

async function getCounterparties(client: SupabaseClient, farmId: string) {
  return (await readFarmRows(
    client, 'counterparties', 'id, farm_id, role, name, phone, email, address', farmId, 'name',
  )).map(mapCounterparty)
}

async function getProductionData(client: SupabaseClient, farmId: string): Promise<Partial<WorkflowData>> {
  const [recordRows, sourceOptions] = await Promise.all([
    readFarmRows(
      client,
      'production_records',
      'id, farm_id, item_id, quantity, recorded_on, animal_id, batch_id, notes',
      farmId,
      'recorded_on',
    ),
    getSourceOptions(client, farmId),
  ])
  const productRows = await   readFarmRows(client, 'inventory_items', 'id, name, unit, category, is_active', farmId, 'name')
  const products = new Map(productRows
    .filter((row) => row.category === 'product')
    .map((row) => [text(row.id, 'id', 'product item'), row]))
  const animals = new Map(sourceOptions.animals.map((entry) => [entry.id, entry]))
  const batches = new Map(sourceOptions.batches.map((entry) => [entry.id, entry]))
  const production: ProductionRecord[] = recordRows.map((row) => {
    const item = products.get(text(row.item_id, 'item id', 'production record'))
    if (!item) throw new Error('A production record refers to an unavailable product item.')
    const animalId = nullableText(row.animal_id, 'animal id', 'production record')
    const batchId = nullableText(row.batch_id, 'batch id', 'production record')
    const source = animalId ? animals.get(animalId) : batchId ? batches.get(batchId) : undefined
    if (!source) throw new Error('A production record refers to an unavailable farm source.')
    return {
      id: text(row.id, 'id', 'production record'),
      farmId: text(row.farm_id, 'farm id', 'production record'),
      itemId: text(row.item_id, 'item id', 'production record'),
      itemName: text(item.name, 'name', 'product item'),
      unit: text(item.unit, 'unit', 'product item'),
      quantity: numeric(row.quantity, 'quantity', 'production record'),
      recordedOn: text(row.recorded_on, 'recorded date', 'production record'),
      animalId,
      batchId,
      sourceLabel: source.label,
      notes: nullableText(row.notes, 'notes', 'production record'),
    }
  })
  return { production, ...sourceOptions }
}

async function getHealthData(client: SupabaseClient, farmId: string): Promise<Partial<WorkflowData>> {
  const [recordRows, consumptionRows, sourceOptions] = await Promise.all([
    readFarmRows(
      client,
      'health_records',
      'id, farm_id, animal_id, batch_id, event_type, recorded_on, description, medicine_item_id, notes',
      farmId,
      'recorded_on',
    ),
    readFarmRows(client, 'inventory_consumptions', 'id, health_record_id, quantity', farmId, 'consumed_on'),
    getSourceOptions(client, farmId),
  ])
  const itemById = new Map(sourceOptions.items.map((item) => [item.id, item]))
  const animalById = new Map(sourceOptions.animals.map((animal) => [animal.id, animal]))
  const batchById = new Map(sourceOptions.batches.map((batch) => [batch.id, batch]))
  const quantityByHealthId = new Map(consumptionRows
    .filter((row) => row.health_record_id !== null)
    .map((row) => [text(row.health_record_id, 'health record id', 'medicine consumption'), numeric(row.quantity, 'quantity', 'medicine consumption')]))
  const health: HealthRecord[] = recordRows.map((row) => {
    const animalId = nullableText(row.animal_id, 'animal id', 'health record')
    const batchId = nullableText(row.batch_id, 'batch id', 'health record')
    const target = animalId ? animalById.get(animalId) : batchId ? batchById.get(batchId) : undefined
    if (!target) throw new Error('A health record refers to an unavailable farm animal or poultry batch.')
    const medicineItemId = nullableText(row.medicine_item_id, 'medicine item id', 'health record')
    const medicine = medicineItemId ? itemById.get(medicineItemId) : undefined
    if (medicineItemId && (!medicine || medicine.category !== 'medicine')) {
      throw new Error('A health record refers to an unavailable medicine item.')
    }
    return {
      id: text(row.id, 'id', 'health record'),
      farmId: text(row.farm_id, 'farm id', 'health record'),
      animalId,
      batchId,
      targetLabel: target.label,
      eventType: validEnum(row.event_type, ['checkup', 'illness', 'treatment', 'vaccination', 'death'] as const, 'event type', 'health record'),
      recordedOn: text(row.recorded_on, 'recorded date', 'health record'),
      description: text(row.description, 'description', 'health record'),
      medicineItemId,
      medicineName: medicine?.name ?? null,
      quantity: quantityByHealthId.get(text(row.id, 'id', 'health record')) ?? null,
      medicineUnit: medicine?.unit ?? null,
      notes: nullableText(row.notes, 'notes', 'health record'),
    }
  })
  return { health, ...sourceOptions }
}

async function getBreedingData(client: SupabaseClient, farmId: string): Promise<Partial<WorkflowData>> {
  const [eventRows, animals] = await Promise.all([
    readFarmRows(
      client,
      'breeding_events',
      'id, farm_id, dam_id, sire_id, event_type, event_date, result, expected_due_date, notes',
      farmId,
      'event_date',
    ),
    getSourceOptions(client, farmId).then((options) => options.animals),
  ])
  const animalById = new Map(animals.map((animal) => [animal.id, animal]))
  const breeding: BreedingEvent[] = eventRows.map((row) => {
    const damId = text(row.dam_id, 'dam id', 'breeding event')
    const sireId = nullableText(row.sire_id, 'sire id', 'breeding event')
    const dam = animalById.get(damId)
    const sire = sireId ? animalById.get(sireId) : undefined
    if (!dam || (sireId && !sire)) throw new Error('A breeding event refers to an unavailable farm animal.')
    return {
      id: text(row.id, 'id', 'breeding event'),
      farmId: text(row.farm_id, 'farm id', 'breeding event'),
      damId,
      damLabel: dam.label,
      sireId,
      sireLabel: sire?.label ?? null,
      eventType: validEnum(row.event_type, ['mating', 'pregnancy_check', 'birth'] as const, 'event type', 'breeding event'),
      eventDate: text(row.event_date, 'event date', 'breeding event'),
      result: row.result === null ? null : validEnum(row.result, ['pregnant', 'not_pregnant', 'unknown'] as const, 'result', 'breeding event'),
      expectedDueDate: nullableText(row.expected_due_date, 'expected due date', 'breeding event'),
      notes: nullableText(row.notes, 'notes', 'breeding event'),
    }
  })
  return { breeding, animals }
}

async function getTasks(client: SupabaseClient, farmId: string): Promise<Partial<WorkflowData>> {
  const rows = await readFarmRows(
    client, 'tasks', 'id, farm_id, title, description, due_on, status, completed_at, created_at', farmId, 'created_at',
  )
  const tasks: FarmTask[] = rows.map((row) => ({
    id: text(row.id, 'id', 'task'),
    farmId: text(row.farm_id, 'farm id', 'task'),
    title: text(row.title, 'title', 'task'),
    description: nullableText(row.description, 'description', 'task'),
    dueOn: nullableText(row.due_on, 'due date', 'task'),
    status: validEnum(row.status, ['open', 'done'] as const, 'status', 'task'),
    completedAt: nullableText(row.completed_at, 'completion date', 'task'),
    createdAt: text(row.created_at, 'creation date', 'task'),
  }))
  return { tasks }
}

async function getFinance(client: SupabaseClient, farmId: string): Promise<Partial<WorkflowData>> {
  const [expenseRows, balanceRows, paymentRows, counterparties] = await Promise.all([
    readFarmRows(client, 'expenses', 'id, farm_id, category, amount, spent_on, description, supplier_id, created_at', farmId, 'spent_on'),
    readFarmRows(client, 'payment_balances', 'target_id, target_type, paid_amount, balance_amount', farmId, ['target_id', 'target_type']),
    readFarmRows(client, 'payments', 'id, expense_id, amount, paid_on, method, reference', farmId, 'paid_on'),
    getCounterparties(client, farmId),
  ])
  const supplierById = new Map(counterparties.map((entry) => [entry.id, entry]))
  const balanceById = new Map(balanceRows
    .filter((row) => row.target_type === 'expense')
    .map((row) => [text(row.target_id, 'target id', 'payment balance'), row]))
  const expenses: ExpenseRecord[] = expenseRows.map((row) => {
    const id = text(row.id, 'id', 'expense')
    const balance = balanceById.get(id)
    if (!balance) throw new Error('An expense is missing its authoritative payment balance.')
    const supplierId = nullableText(row.supplier_id, 'supplier id', 'expense')
    const supplier = supplierId ? supplierById.get(supplierId) : undefined
    return {
      id,
      farmId: text(row.farm_id, 'farm id', 'expense'),
      category: validEnum(row.category, ['labor', 'utilities', 'veterinary', 'transport', 'maintenance', 'other'] as const, 'category', 'expense'),
      amount: numeric(row.amount, 'amount', 'expense'),
      spentOn: text(row.spent_on, 'spent date', 'expense'),
      description: text(row.description, 'description', 'expense'),
      supplierId,
      supplierName: supplier?.name ?? null,
      paidAmount: numeric(balance.paid_amount, 'paid amount', 'payment balance'),
      balanceAmount: numeric(balance.balance_amount, 'balance amount', 'payment balance'),
      createdAt: text(row.created_at, 'creation date', 'expense'),
    }
  })
  const expensePayments: ExpensePayment[] = paymentRows
    .filter((row) => row.expense_id !== null)
    .map((row) => ({
      id: text(row.id, 'id', 'payment'),
      expenseId: text(row.expense_id, 'expense id', 'payment'),
      amount: numeric(row.amount, 'amount', 'payment'),
      paidOn: text(row.paid_on, 'payment date', 'payment'),
      method: row.method === null ? null : validEnum(row.method, ['cash', 'bank_transfer', 'mobile_money', 'card', 'other'] as const, 'method', 'payment'),
      reference: nullableText(row.reference, 'reference', 'payment'),
    }))
  return { expenses, expensePayments, counterparties }
}

async function getReportData(client: SupabaseClient, farmId: string): Promise<ReportData> {
  const [
    salesRows, saleTotals, purchasesRows, purchaseTotals, expenseRows, balances, paymentRows,
    items, inventoryBalances, animals, animalStatuses, batches, batchBalances, productionRows,
  ] = await Promise.all([
    readFarmRows(client, 'sales', 'id, sold_on', farmId, 'sold_on'),
    readFarmRows(client, 'sale_totals', 'sale_id, total_amount', farmId, 'sale_id'),
    readFarmRows(client, 'purchases', 'id, purchased_on', farmId, 'purchased_on'),
    readFarmRows(client, 'purchase_totals', 'purchase_id, total_amount', farmId, 'purchase_id'),
    readFarmRows(client, 'expenses', 'id, spent_on, category, amount', farmId, 'spent_on'),
    readFarmRows(client, 'payment_balances', 'target_id, target_type, total_amount, paid_amount, balance_amount', farmId, ['target_id', 'target_type']),
    readFarmRows(client, 'payments', 'id, sale_id, purchase_id, expense_id, amount, paid_on', farmId, 'paid_on'),
    readFarmRows(client, 'inventory_items', 'id, name, category, unit, reorder_level', farmId, 'name'),
    readFarmRows(client, 'inventory_balances', 'item_id, quantity_on_hand', farmId, 'item_id'),
    readFarmRows(client, 'animals', 'id, species', farmId, 'id'),
    readFarmRows(client, 'animal_status', 'animal_id, status', farmId, 'animal_id'),
    readFarmRows(client, 'poultry_batches', 'id, species, purpose', farmId, 'id'),
    readFarmRows(client, 'poultry_batch_balances', 'batch_id, current_count', farmId, 'batch_id'),
    readFarmRows(client, 'production_records', 'id, item_id, quantity, recorded_on', farmId, 'recorded_on'),
  ])
  const balanceById = new Map(balances.map((row) => [
    `${text(row.target_type, 'target type', 'payment balance')}:${text(row.target_id, 'target id', 'payment balance')}`,
    row,
  ]))
  const totalBySaleId = new Map(saleTotals.map((row) => [text(row.sale_id, 'sale id', 'sale total'), numeric(row.total_amount, 'total amount', 'sale total')]))
  const totalByPurchaseId = new Map(purchaseTotals.map((row) => [text(row.purchase_id, 'purchase id', 'purchase total'), numeric(row.total_amount, 'total amount', 'purchase total')]))
  const sales = salesRows.map((row) => {
    const id = text(row.id, 'id', 'sale')
    const balance = balanceById.get(`sale:${id}`)
    if (!balance || !totalBySaleId.has(id)) throw new Error('A sale is missing its calculated totals or payment balance.')
    return {
      id,
      soldOn: text(row.sold_on, 'sold date', 'sale'),
      totalAmount: totalBySaleId.get(id)!,
      paidAmount: numeric(balance.paid_amount, 'paid amount', 'payment balance'),
      balanceAmount: numeric(balance.balance_amount, 'balance amount', 'payment balance'),
    }
  })
  const purchases = purchasesRows.map((row) => {
    const id = text(row.id, 'id', 'purchase')
    const balance = balanceById.get(`purchase:${id}`)
    if (!balance || !totalByPurchaseId.has(id)) throw new Error('A purchase is missing its calculated totals or payment balance.')
    return {
      id,
      purchasedOn: text(row.purchased_on, 'purchase date', 'purchase'),
      totalAmount: totalByPurchaseId.get(id)!,
      paidAmount: numeric(balance.paid_amount, 'paid amount', 'payment balance'),
      balanceAmount: numeric(balance.balance_amount, 'balance amount', 'payment balance'),
    }
  })
  const expenses = expenseRows.map((row) => {
    const id = text(row.id, 'id', 'expense')
    const balance = balanceById.get(`expense:${id}`)
    if (!balance) throw new Error('An expense is missing its authoritative payment balance.')
    return {
      id,
      spentOn: text(row.spent_on, 'spent date', 'expense'),
      category: validEnum(row.category, ['labor', 'utilities', 'veterinary', 'transport', 'maintenance', 'other'] as const, 'category', 'expense'),
      amount: numeric(row.amount, 'amount', 'expense'),
      paidAmount: numeric(balance.paid_amount, 'paid amount', 'payment balance'),
      balanceAmount: numeric(balance.balance_amount, 'balance amount', 'payment balance'),
    }
  })
  const payments = paymentRows.map((row) => {
    const targets = [
      row.sale_id === null ? null : 'sale',
      row.purchase_id === null ? null : 'purchase',
      row.expense_id === null ? null : 'expense',
    ].filter((value): value is string => value !== null)
    if (targets.length !== 1) throw new Error('A payment does not have exactly one valid target.')
    return {
      id: text(row.id, 'id', 'payment'),
      paidOn: text(row.paid_on, 'payment date', 'payment'),
      amount: numeric(row.amount, 'amount', 'payment'),
      targetType: validEnum(targets[0], ['sale', 'purchase', 'expense'] as const, 'target type', 'payment'),
    }
  })
  const itemBalanceById = new Map(inventoryBalances.map((row) => [text(row.item_id, 'item id', 'inventory balance'), row.quantity_on_hand]))
  const inventory = items.map((row) => ({
    id: text(row.id, 'id', 'inventory item'),
    name: text(row.name, 'name', 'inventory item'),
    category: text(row.category, 'category', 'inventory item'),
    unit: text(row.unit, 'unit', 'inventory item'),
    quantityOnHand: numeric(itemBalanceById.get(text(row.id, 'id', 'inventory item')), 'quantity on hand', 'inventory balance'),
    reorderLevel: row.reorder_level === null ? null : numeric(row.reorder_level, 'reorder level', 'inventory item'),
  }))
  const animalStatusById = new Map(animalStatuses.map((row) => [text(row.animal_id, 'animal id', 'animal status'), row.status]))
  const animalReport = animals.map((row) => ({
    id: text(row.id, 'id', 'animal'),
    species: text(row.species, 'species', 'animal'),
    status: validEnum(animalStatusById.get(text(row.id, 'id', 'animal')), ['active', 'sold', 'dead'] as const, 'status', 'animal status'),
  }))
  const batchCountById = new Map(batchBalances.map((row) => [text(row.batch_id, 'batch id', 'poultry balance'), row.current_count]))
  const poultry = batches.map((row) => ({
    id: text(row.id, 'id', 'poultry batch'),
    species: text(row.species, 'species', 'poultry batch'),
    purpose: text(row.purpose, 'purpose', 'poultry batch'),
    currentCount: numeric(batchCountById.get(text(row.id, 'id', 'poultry batch')), 'current count', 'poultry balance'),
  }))
  const itemById = new Map(inventory.map((row) => [row.id, row]))
  const production = productionRows.map((row) => {
    const item = itemById.get(text(row.item_id, 'item id', 'production record'))
    if (!item) throw new Error('A production record refers to an unavailable inventory item.')
    return {
      id: text(row.id, 'id', 'production record'),
      itemName: item.name,
      unit: item.unit,
      quantity: numeric(row.quantity, 'quantity', 'production record'),
      recordedOn: text(row.recorded_on, 'recorded date', 'production record'),
    }
  })
  return { sales, purchases, expenses, payments, inventory, animals: animalReport, poultry, production }
}

export async function getWorkflowData(
  client: SupabaseClient,
  farmId: string,
  section: WorkflowSection,
): Promise<WorkflowData> {
  const sectionData = section === 'production' ? await getProductionData(client, farmId)
    : section === 'health' ? await getHealthData(client, farmId)
      : section === 'breeding' ? await getBreedingData(client, farmId)
        : section === 'tasks' ? await getTasks(client, farmId)
          : section === 'suppliers' ? { counterparties: await getCounterparties(client, farmId) }
            : section === 'finance' ? await getFinance(client, farmId)
              : { report: await getReportData(client, farmId) }
  return { ...emptyWorkflowData, ...sectionData }
}

export async function recordProduction(
  client: SupabaseClient,
  farmId: string,
  requestId: string,
  input: ProductionInput,
) {
  const { data, error } = await client.rpc('record_production', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_item_id: input.itemId,
    p_quantity: input.quantity,
    p_recorded_on: input.recordedOn,
    p_animal_id: input.animalId,
    p_batch_id: input.batchId,
    p_notes: input.notes,
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The production operation returned an invalid record ID.')
  return data
}

export async function recordHealthEvent(
  client: SupabaseClient,
  farmId: string,
  requestId: string,
  input: HealthEventInput,
) {
  const { data, error } = await client.rpc('record_health_event', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_animal_id: input.animalId,
    p_batch_id: input.batchId,
    p_event_type: input.eventType,
    p_recorded_on: input.recordedOn,
    p_description: input.description,
    p_medicine_item_id: input.medicineItemId,
    p_quantity: input.quantity,
    p_notes: input.notes,
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The health event operation returned an invalid record ID.')
  return data
}

export async function createBreedingEvent(
  client: SupabaseClient,
  farmId: string,
  input: BreedingEventInput,
) {
  const { data, error } = await client.from('breeding_events').insert({
    farm_id: farmId,
    dam_id: input.damId,
    sire_id: input.sireId,
    event_type: input.eventType,
    event_date: input.eventDate,
    result: input.result || null,
    expected_due_date: input.expectedDueDate,
    notes: input.notes,
  }).select('id').single()
  if (error) throw error
  if (!isObject(data) || typeof data.id !== 'string') throw new Error('The breeding event response was invalid.')
  return data.id
}

export async function createTask(client: SupabaseClient, farmId: string, input: FarmTaskInput) {
  const { data, error } = await client.from('tasks').insert({
    farm_id: farmId,
    title: input.title,
    description: input.description,
    due_on: input.dueOn,
    status: 'open',
  }).select('id').single()
  if (error) throw error
  if (!isObject(data) || typeof data.id !== 'string') throw new Error('The task response was invalid.')
  return data.id
}

export async function updateTask(client: SupabaseClient, farmId: string, taskId: string, input: FarmTaskInput) {
  const { data, error } = await client.from('tasks').update({
    title: input.title,
    description: input.description,
    due_on: input.dueOn,
  }).eq('farm_id', farmId).eq('id', taskId).select('id').single()
  if (error) throw error
  if (!isObject(data) || typeof data.id !== 'string') throw new Error('The task update did not return a task ID.')
}

export async function setTaskStatus(
  client: SupabaseClient,
  farmId: string,
  taskId: string,
  status: 'open' | 'done',
) {
  const { data, error } = await client.from('tasks').update({ status })
    .eq('farm_id', farmId).eq('id', taskId).select('id').single()
  if (error) throw error
  if (!isObject(data) || typeof data.id !== 'string') throw new Error('The task status update did not return a task ID.')
}

export async function deleteTask(client: SupabaseClient, farmId: string, taskId: string) {
  const { data, error } = await client.from('tasks').delete()
    .eq('farm_id', farmId).eq('id', taskId).select('id').single()
  if (error) throw error
  if (!isObject(data) || typeof data.id !== 'string') throw new Error('The task deletion did not return a task ID.')
}

export async function saveCounterparty(
  client: SupabaseClient,
  farmId: string,
  input: CounterpartyInput,
  counterpartyId?: string,
) {
  const fields = {
    role: input.role,
    name: input.name,
    phone: input.phone,
    email: input.email,
    address: input.address,
  }
  const result = counterpartyId
    ? await client.from('counterparties').update(fields).eq('farm_id', farmId).eq('id', counterpartyId).select('id').single()
    : await client.from('counterparties').insert({ farm_id: farmId, ...fields }).select('id').single()
  if (result.error) throw result.error
  if (!isObject(result.data) || typeof result.data.id !== 'string') throw new Error('The contact response was invalid.')
  return result.data.id
}

export async function recordExpense(
  client: SupabaseClient,
  farmId: string,
  requestId: string,
  input: ExpenseInput,
) {
  const { data, error } = await client.rpc('record_expense', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_supplier_id: input.supplierId,
    p_category: input.category,
    p_amount: input.amount,
    p_spent_on: input.spentOn,
    p_description: input.description,
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The expense operation returned an invalid record ID.')
  return data
}

export async function recordExpensePayment(
  client: SupabaseClient,
  farmId: string,
  expenseId: string,
  requestId: string,
  input: ExpensePaymentInput,
) {
  const { data, error } = await client.rpc('record_payment', {
    p_farm_id: farmId,
    p_request_id: requestId,
    p_sale_id: null,
    p_purchase_id: null,
    p_expense_id: expenseId,
    p_amount: input.amount,
    p_paid_on: input.paidOn,
    p_method: input.method || null,
    p_reference: input.reference,
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The payment operation returned an invalid record ID.')
  return data
}
