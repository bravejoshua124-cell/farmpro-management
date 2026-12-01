import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { demoFarmId } from '../../farms/demo/farmDemoData'
import { useDemoInventory } from '../../inventory/demo/DemoInventoryProvider'
import { useDemoLivestock } from '../../livestock/demo/DemoLivestockProvider'
import { useDemoPoultry } from '../../poultry/demo/DemoPoultryProvider'
import { useDemoPurchases } from '../../purchases/demo/DemoPurchasesProvider'
import { useDemoSales } from '../../sales/demo/DemoSalesProvider'
import { demoPurchaseSuppliers } from '../../purchases/demo/purchasesDemoData'
import { demoSalesCustomers } from '../../sales/demo/salesDemoData'
import { expensePaymentSchema, expenseSchema, healthEventSchema, productionSchema, taskSchema, breedingEventSchema, counterpartySchema } from '../workflowSchemas'
import type {
  BreedingEvent,
  Counterparty,
  DemoWorkflowStore,
  ExpensePayment,
  ExpenseRecord,
  FarmTask,
  HealthRecord,
  ProductionRecord,
  WorkflowData,
} from '../workflowTypes'

const DemoWorkflowsContext = createContext<DemoWorkflowStore | null>(null)

const initialCounterparties: Counterparty[] = [
  ...demoPurchaseSuppliers.map((supplier) => ({
    ...supplier,
    farmId: demoFarmId,
    role: 'supplier' as const,
    phone: null,
    email: null,
    address: null,
  })),
  ...demoSalesCustomers.map((customer) => ({
    ...customer,
    farmId: demoFarmId,
    role: 'customer' as const,
    phone: null,
    email: null,
    address: null,
  })),
]

const initialProduction: ProductionRecord[] = [{
  id: 'demo-production-egg-trays',
  farmId: demoFarmId,
  itemId: 'demo-inventory-product',
  itemName: 'Egg trays',
  unit: 'tray',
  quantity: '20',
  recordedOn: '2026-11-21',
  animalId: null,
  batchId: 'demo-poultry-layers-04',
  sourceLabel: 'Layer house · Cycle 04',
  notes: null,
}]

const initialHealth: HealthRecord[] = [
  {
    id: 'demo-health-layer-checkup',
    farmId: demoFarmId,
    animalId: null,
    batchId: 'demo-poultry-layers-04',
    targetLabel: 'Layer house · Cycle 04',
    eventType: 'checkup',
    recordedOn: '2026-11-12',
    description: 'Routine flock health check',
    medicineItemId: null,
    medicineName: null,
    quantity: null,
    medicineUnit: null,
    notes: 'Birds in good condition.',
  },
  {
    id: 'demo-health-layer-vaccination',
    farmId: demoFarmId,
    animalId: null,
    batchId: 'demo-poultry-layers-04',
    targetLabel: 'Layer house · Cycle 04',
    eventType: 'vaccination',
    recordedOn: '2026-11-20',
    description: 'Flock vaccination record',
    medicineItemId: 'demo-inventory-medicine',
    medicineName: 'Vitamin supplement',
    quantity: '5',
    medicineUnit: 'l',
    notes: null,
  },
  {
    id: 'demo-health-malaika',
    farmId: demoFarmId,
    animalId: 'demo-animal-malaika',
    batchId: null,
    targetLabel: 'Malaika',
    eventType: 'checkup',
    recordedOn: '2026-10-03',
    description: 'Routine health check',
    medicineItemId: null,
    medicineName: null,
    quantity: null,
    medicineUnit: null,
    notes: 'Good condition.',
  },
]

const initialBreeding: BreedingEvent[] = [{
  id: 'demo-breeding-malaika',
  farmId: demoFarmId,
  damId: 'demo-animal-malaika',
  damLabel: 'Malaika',
  sireId: 'demo-animal-mzee',
  sireLabel: 'Mzee',
  eventType: 'mating',
  eventDate: '2026-09-10',
  result: null,
  expectedDueDate: '2027-02-05',
  notes: null,
}]

const initialTasks: FarmTask[] = [
  {
    id: 'demo-task-check-flock',
    farmId: demoFarmId,
    title: 'Check the layer flock',
    description: 'Review the morning health and feed records.',
    dueOn: '2026-11-26',
    status: 'open',
    completedAt: null,
    createdAt: '2026-11-20T08:00:00.000Z',
  },
  {
    id: 'demo-task-restock-medicine',
    farmId: demoFarmId,
    title: 'Restock poultry vitamin mix',
    description: null,
    dueOn: '2026-11-28',
    status: 'open',
    completedAt: null,
    createdAt: '2026-11-21T08:00:00.000Z',
  },
  {
    id: 'demo-task-review-goats',
    farmId: demoFarmId,
    title: 'Review goat health records',
    description: null,
    dueOn: '2026-12-01',
    status: 'open',
    completedAt: null,
    createdAt: '2026-11-22T08:00:00.000Z',
  },
]

const initialExpenses: ExpenseRecord[] = [{
  id: 'demo-expense-labor',
  farmId: demoFarmId,
  category: 'labor',
  amount: '460000',
  spentOn: '2026-11-11',
  description: 'Seasonal farm labor',
  supplierId: null,
  supplierName: null,
  paidAmount: '100000',
  balanceAmount: '360000',
  createdAt: '2026-11-11T09:00:00.000Z',
}]

const initialExpensePayments: ExpensePayment[] = [{
  id: 'demo-expense-payment-labor',
  expenseId: 'demo-expense-labor',
  amount: '100000',
  paidOn: '2026-11-12',
  method: 'mobile_money',
  reference: 'EXP-001',
}]

function requestReplay(
  results: Map<string, { signature: string; id: string }>,
  operation: string,
  requestId: string,
  signature: string,
) {
  const previous = results.get(`${operation}:${requestId}`)
  if (!previous) return null
  if (previous.signature !== signature) {
    throw new Error('This request ID was already used for a different operation.')
  }
  return previous.id
}

function requireValid<T>(result: { success: boolean; data?: T; error?: { issues: { message: string }[] } }): T {
  if (!result.success || !result.data) {
    throw new Error(result.error?.issues[0]?.message ?? 'Review the details and try again.')
  }
  return result.data
}

export function DemoWorkflowsProvider({ children }: { children: ReactNode }) {
  const inventory = useDemoInventory()
  const livestock = useDemoLivestock()
  const poultry = useDemoPoultry()
  const purchases = useDemoPurchases()
  const sales = useDemoSales()
  const emptyScenario = new URLSearchParams(window.location.search).get('scenario') === 'empty-workflows'
  const [production, setProduction] = useState<ProductionRecord[]>(() => emptyScenario ? [] : initialProduction)
  const [health, setHealth] = useState<HealthRecord[]>(() => emptyScenario ? [] : initialHealth)
  const [breeding, setBreeding] = useState<BreedingEvent[]>(() => emptyScenario ? [] : initialBreeding)
  const [tasks, setTasks] = useState<FarmTask[]>(() => emptyScenario ? [] : initialTasks)
  const [counterparties, setCounterparties] = useState<Counterparty[]>(() => initialCounterparties.map((entry) => ({ ...entry })))
  const [expenseRecords, setExpenseRecords] = useState<ExpenseRecord[]>(() => emptyScenario ? [] : initialExpenses)
  const [expensePayments, setExpensePayments] = useState<ExpensePayment[]>(() => emptyScenario ? [] : initialExpensePayments)
  const requests = useRef(new Map<string, { signature: string; id: string }>())

  const expenses = useMemo(() => expenseRecords.map((expense) => {
    const paid = expensePayments
      .filter((payment) => payment.expenseId === expense.id)
      .reduce((sum, payment) => sum + BigInt(payment.amount), 0n)
    const total = BigInt(expense.amount)
    return {
      ...expense,
      paidAmount: paid.toString(),
      balanceAmount: (total > paid ? total - paid : 0n).toString(),
    }
  }), [expensePayments, expenseRecords])

  const report = useMemo<WorkflowData['report']>(() => {
    if (!sales || !purchases || !inventory || !livestock || !poultry) return null
    const saleRows = sales.sales.map((sale) => ({
      id: sale.id,
      soldOn: sale.soldOn,
      totalAmount: sale.totalAmount,
      paidAmount: sale.paidAmount,
      balanceAmount: sale.balanceAmount,
    }))
    const purchaseRows = purchases.purchases.map((purchase) => ({
      id: purchase.id,
      purchasedOn: purchase.purchasedOn,
      totalAmount: purchase.totalAmount,
      paidAmount: purchase.paidAmount,
      balanceAmount: purchase.balanceAmount,
    }))
    const payments = [
      ...sales.sales.flatMap((sale) => sales.getDetails(sale.id).payments.map((payment) => ({
        id: payment.id,
        paidOn: payment.paidOn,
        amount: payment.amount,
        targetType: 'sale' as const,
      }))),
      ...purchases.purchases.flatMap((purchase) => purchases.getDetails(purchase.id).payments.map((payment) => ({
        id: payment.id,
        paidOn: payment.paidOn,
        amount: payment.amount,
        targetType: 'purchase' as const,
      }))),
      ...expensePayments.map((payment) => ({
        id: payment.id,
        paidOn: payment.paidOn,
        amount: payment.amount,
        targetType: 'expense' as const,
      })),
    ]
    return {
      sales: saleRows,
      purchases: purchaseRows,
      expenses: expenses.map((expense) => ({
        id: expense.id,
        spentOn: expense.spentOn,
        category: expense.category,
        amount: expense.amount,
        paidAmount: expense.paidAmount,
        balanceAmount: expense.balanceAmount,
      })),
      payments,
      inventory: inventory.items.map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        unit: item.unit,
        quantityOnHand: String(item.quantityOnHand),
        reorderLevel: item.reorderLevel === null ? null : String(item.reorderLevel),
      })),
      animals: livestock.animals.map((animal) => ({
        id: animal.id,
        species: animal.species,
        status: animal.status,
      })),
      poultry: poultry.batches.map((batch) => ({
        id: batch.id,
        species: batch.species,
        purpose: batch.purpose,
        currentCount: String(batch.currentCount),
      })),
      production: production.map((record) => ({
        id: record.id,
        itemName: record.itemName,
        unit: record.unit,
        quantity: record.quantity,
        recordedOn: record.recordedOn,
      })),
    }
  }, [expensePayments, expenses, inventory, livestock, production, purchases, poultry, sales])

  const data = useMemo<WorkflowData>(() => ({
    production,
    health,
    breeding,
    tasks,
    counterparties,
    expenses,
    expensePayments,
    animals: (livestock?.animals ?? []).map((animal) => ({
      id: animal.id,
      label: animal.name || animal.tagCode || animal.species,
      species: animal.species,
      sex: animal.sex,
      status: animal.status,
    })),
    batches: (poultry?.batches ?? []).map((batch) => ({
      id: batch.id,
      label: batch.batchName || `${batch.species} · ${batch.purpose}`,
      species: batch.species,
      purpose: batch.purpose,
      currentCount: batch.currentCount,
    })),
    items: (inventory?.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      quantityOnHand: item.quantityOnHand,
      isActive: item.isActive,
    })),
    report,
  }), [breeding, counterparties, expenses, health, inventory?.items, livestock?.animals, poultry?.batches, production, report, tasks])

  const saveProduction = useCallback(async (input: Parameters<DemoWorkflowStore['saveProduction']>[0], requestId: string) => {
    const parsed = requireValid(productionSchema.safeParse({
      itemId: input.itemId,
      quantity: input.quantity,
      recordedOn: input.recordedOn,
      animalId: input.animalId ?? '',
      batchId: input.batchId ?? '',
      notes: input.notes ?? '',
    }))
    const item = data.items.find((entry) => entry.id === parsed.itemId)
    if (!inventory || !item || item.category !== 'product' || !item.isActive) {
      throw new Error('Choose an active product inventory item.')
    }
    const animalId = parsed.animalId || null
    const batchId = parsed.batchId || null
    const source = animalId ? data.animals.find((entry) => entry.id === animalId)
      : data.batches.find((entry) => entry.id === batchId)
    if (!source) throw new Error('Choose an animal or poultry batch from this farm.')
    const normalized = { ...input, animalId, batchId, quantity: parsed.quantity, recordedOn: parsed.recordedOn }
    const signature = JSON.stringify(normalized)
    const replay = requestReplay(requests.current, 'production', requestId, signature)
    if (replay) return replay
    const id = `demo-production-${window.crypto.randomUUID()}`
    inventory.recordProduction(item.id, Number(parsed.quantity), parsed.recordedOn, source.label, requestId)
    setProduction((current) => [{
      id,
      farmId: demoFarmId,
      itemId: item.id,
      itemName: item.name,
      unit: item.unit,
      quantity: parsed.quantity,
      recordedOn: parsed.recordedOn,
      animalId,
      batchId,
      sourceLabel: source.label,
      notes: parsed.notes || null,
    }, ...current])
    requests.current.set(`production:${requestId}`, { signature, id })
    return id
  }, [data, inventory])

  const saveHealthEvent = useCallback(async (input: Parameters<DemoWorkflowStore['saveHealthEvent']>[0], requestId: string) => {
    const parsed = requireValid(healthEventSchema.safeParse({
      animalId: input.animalId ?? '',
      batchId: input.batchId ?? '',
      eventType: input.eventType,
      recordedOn: input.recordedOn,
      description: input.description,
      medicineItemId: input.medicineItemId ?? '',
      quantity: input.quantity ?? '',
      notes: input.notes ?? '',
    }))
    const animalId = parsed.animalId || null
    const batchId = parsed.batchId || null
    const animal = animalId ? data.animals.find((entry) => entry.id === animalId) : undefined
    const target = animal ?? (batchId ? data.batches.find((entry) => entry.id === batchId) : undefined)
    if (!target || (parsed.eventType === 'death' && (!animal || animal.status !== 'active'))) {
      throw new Error('Choose an active farm animal for a death record, or an available animal or batch.')
    }
    const medicine = parsed.medicineItemId ? data.items.find((item) => item.id === parsed.medicineItemId) : undefined
    if (parsed.medicineItemId && (!medicine || medicine.category !== 'medicine' || !medicine.isActive)) {
      throw new Error('Choose an active medicine item.')
    }
    const normalized = {
      animalId,
      batchId,
      eventType: parsed.eventType,
      recordedOn: parsed.recordedOn,
      description: parsed.description,
      medicineItemId: medicine?.id ?? null,
      quantity: parsed.quantity || null,
      notes: parsed.notes || null,
    }
    const signature = JSON.stringify(normalized)
    const replay = requestReplay(requests.current, 'health', requestId, signature)
    if (replay) return replay
    const id = `demo-health-${window.crypto.randomUUID()}`
    if (medicine && parsed.quantity) {
      if (!inventory) throw new Error('The local inventory preview is unavailable. Try again.')
      inventory.recordHealthMedicineConsumption(medicine.id, {
        quantity: Number(parsed.quantity),
        consumedOn: parsed.recordedOn,
        animalId,
        batchId,
        notes: parsed.notes || null,
      }, requestId)
    }
    if (parsed.eventType === 'death' && animalId) livestock?.markDead(animalId, parsed.recordedOn, parsed.description)
    const record: HealthRecord = {
      id,
      farmId: demoFarmId,
      animalId,
      batchId,
      targetLabel: target.label,
      eventType: parsed.eventType,
      recordedOn: parsed.recordedOn,
      description: parsed.description,
      medicineItemId: medicine?.id ?? null,
      medicineName: medicine?.name ?? null,
      quantity: parsed.quantity || null,
      medicineUnit: medicine?.unit ?? null,
      notes: parsed.notes || null,
    }
    setHealth((current) => [record, ...current])
    requests.current.set(`health:${requestId}`, { signature, id })
    return id
  }, [data.animals, data.batches, data.items, inventory, livestock])

  const saveBreedingEvent = useCallback(async (input: Parameters<DemoWorkflowStore['saveBreedingEvent']>[0]) => {
    const parsed = requireValid(breedingEventSchema.safeParse({
      ...input,
      sireId: input.sireId ?? '',
      result: input.result ?? '',
      expectedDueDate: input.expectedDueDate ?? '',
      notes: input.notes ?? '',
    }))
    const dam = data.animals.find((animal) => animal.id === parsed.damId)
    const sire = parsed.sireId ? data.animals.find((animal) => animal.id === parsed.sireId) : undefined
    if (!dam || dam.sex === 'male') throw new Error('Choose a farm animal that is not known to be male as the dam.')
    if (parsed.sireId && (!sire || sire.sex === 'female' || sire.species !== dam.species)) {
      throw new Error('The sire must be a same-species farm animal that is not known to be female.')
    }
    const record: BreedingEvent = {
      id: `demo-breeding-${window.crypto.randomUUID()}`,
      farmId: demoFarmId,
      damId: dam.id,
      damLabel: dam.label,
      sireId: sire?.id ?? null,
      sireLabel: sire?.label ?? null,
      eventType: parsed.eventType,
      eventDate: parsed.eventDate,
      result: parsed.result || null,
      expectedDueDate: parsed.expectedDueDate || null,
      notes: parsed.notes || null,
    }
    setBreeding((current) => [record, ...current])
    return record.id
  }, [data.animals])

  const saveTask = useCallback(async (input: Parameters<DemoWorkflowStore['saveTask']>[0], taskId?: string) => {
    const parsed = requireValid(taskSchema.safeParse({
      title: input.title,
      description: input.description ?? '',
      dueOn: input.dueOn ?? '',
    }))
    if (taskId && !tasks.some((task) => task.id === taskId)) throw new Error('This task could not be found.')
    const existing = tasks.find((task) => task.id === taskId)
    const record: FarmTask = {
      id: existing?.id ?? `demo-task-${window.crypto.randomUUID()}`,
      farmId: existing?.farmId ?? demoFarmId,
      title: parsed.title,
      description: parsed.description || null,
      dueOn: parsed.dueOn || null,
      status: existing?.status ?? 'open',
      completedAt: existing?.completedAt ?? null,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    }
    setTasks((current) => existing
      ? current.map((task) => task.id === existing.id ? record : task)
      : [record, ...current])
    return record.id
  }, [tasks])

  const setTaskStatus = useCallback(async (taskId: string, status: 'open' | 'done') => {
    const current = tasks.find((task) => task.id === taskId)
    if (!current) throw new Error('This task could not be found.')
    setTasks((rows) => rows.map((task) => task.id === taskId
      ? { ...task, status, completedAt: status === 'done' ? new Date().toISOString() : null }
      : task))
  }, [tasks])

  const deleteTask = useCallback(async (taskId: string) => {
    if (!tasks.some((task) => task.id === taskId)) throw new Error('This task could not be found.')
    setTasks((rows) => rows.filter((task) => task.id !== taskId))
  }, [tasks])

  const saveCounterparty = useCallback(async (
    input: Parameters<DemoWorkflowStore['saveCounterparty']>[0],
    counterpartyId?: string,
  ) => {
    const parsed = requireValid(counterpartySchema.safeParse({
      ...input,
      phone: input.phone ?? '',
      email: input.email ?? '',
      address: input.address ?? '',
    }))
    const existing = counterparties.find((contact) => contact.id === counterpartyId)
    if (counterpartyId && !existing) throw new Error('This contact could not be found.')
    const record: Counterparty = {
      id: existing?.id ?? `demo-contact-${window.crypto.randomUUID()}`,
      farmId: existing?.farmId ?? demoFarmId,
      role: parsed.role,
      name: parsed.name,
      phone: parsed.phone || null,
      email: parsed.email || null,
      address: parsed.address || null,
    }
    if (!purchases) throw new Error('The local purchases preview is unavailable. Try again.')
    if (!sales) throw new Error('The local sales preview is unavailable. Try again.')
    if (record.role === 'supplier' || record.role === 'both') {
      purchases.saveSupplier({ id: record.id, name: record.name })
    } else purchases.removeSupplier(record.id)
    if (record.role === 'customer' || record.role === 'both') {
      sales.saveCustomer({ id: record.id, name: record.name })
    } else sales.removeCustomer(record.id)
    setCounterparties((rows) => existing
      ? rows.map((contact) => contact.id === existing.id ? record : contact)
      : [record, ...rows])
    return record.id
  }, [counterparties, purchases, sales])

  const saveExpense = useCallback(async (input: Parameters<DemoWorkflowStore['saveExpense']>[0], requestId: string) => {
    const parsed = requireValid(expenseSchema.safeParse({
      supplierId: input.supplierId ?? '',
      category: input.category,
      amount: input.amount,
      spentOn: input.spentOn,
      description: input.description,
    }))
    const supplier = parsed.supplierId
      ? counterparties.find((contact) => contact.id === parsed.supplierId && ['supplier', 'both'].includes(contact.role))
      : undefined
    if (parsed.supplierId && !supplier) throw new Error('Choose a supplier contact for this farm.')
    const normalized = { ...input, supplierId: supplier?.id ?? null, amount: parsed.amount, spentOn: parsed.spentOn }
    const signature = JSON.stringify(normalized)
    const replay = requestReplay(requests.current, 'expense', requestId, signature)
    if (replay) return replay
    const id = `demo-expense-${window.crypto.randomUUID()}`
    setExpenseRecords((rows) => [{
      id,
      farmId: demoFarmId,
      category: parsed.category,
      amount: parsed.amount,
      spentOn: parsed.spentOn,
      description: parsed.description,
      supplierId: supplier?.id ?? null,
      supplierName: supplier?.name ?? null,
      paidAmount: '0',
      balanceAmount: parsed.amount,
      createdAt: new Date().toISOString(),
    }, ...rows])
    requests.current.set(`expense:${requestId}`, { signature, id })
    return id
  }, [counterparties])

  const recordExpensePayment = useCallback(async (
    expenseId: string,
    input: Parameters<DemoWorkflowStore['recordExpensePayment']>[1],
    requestId: string,
  ) => {
    const parsed = requireValid(expensePaymentSchema.safeParse({
      ...input,
      method: input.method ?? '',
      reference: input.reference ?? '',
    }))
    const expense = data.expenses.find((record) => record.id === expenseId)
    if (!expense) throw new Error('This expense could not be found.')
    if (BigInt(parsed.amount) > BigInt(expense.balanceAmount)) {
      throw new Error('The payment amount exceeds the outstanding expense balance.')
    }
    const normalized = { expenseId, ...parsed }
    const signature = JSON.stringify(normalized)
    const replay = requestReplay(requests.current, 'expense-payment', requestId, signature)
    if (replay) return replay
    const id = `demo-expense-payment-${window.crypto.randomUUID()}`
    const payment: ExpensePayment = {
      id,
      expenseId,
      amount: parsed.amount,
      paidOn: parsed.paidOn,
      method: parsed.method || null,
      reference: parsed.reference || null,
    }
    setExpensePayments((rows) => [payment, ...rows])
    requests.current.set(`expense-payment:${requestId}`, { signature, id })
    return id
  }, [data.expenses])

  const value = useMemo<DemoWorkflowStore>(() => ({
    data,
    saveProduction,
    saveHealthEvent,
    saveBreedingEvent,
    saveTask,
    setTaskStatus,
    deleteTask,
    saveCounterparty,
    saveExpense,
    recordExpensePayment,
  }), [
    data,
    deleteTask,
    recordExpensePayment,
    saveBreedingEvent,
    saveCounterparty,
    saveExpense,
    saveHealthEvent,
    saveProduction,
    saveTask,
    setTaskStatus,
  ])
  return <DemoWorkflowsContext.Provider value={value}>{children}</DemoWorkflowsContext.Provider>
}

export function useDemoWorkflows() {
  return useContext(DemoWorkflowsContext)
}
