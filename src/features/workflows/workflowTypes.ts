import type { PaymentMethod } from '../../shared/paymentMethods'

export type WorkflowSection = 'production' | 'health' | 'breeding' | 'tasks' | 'suppliers' | 'finance' | 'reports'
export type HealthEventType = 'checkup' | 'illness' | 'treatment' | 'vaccination' | 'death'
export type BreedingEventType = 'mating' | 'pregnancy_check' | 'birth'
export type ExpenseCategory = 'labor' | 'utilities' | 'veterinary' | 'transport' | 'maintenance' | 'other'
export type CounterpartyRole = 'customer' | 'supplier' | 'both'
export type PaymentTarget = 'sale' | 'purchase' | 'expense'

export interface WorkflowAnimalOption {
  id: string
  label: string
  species: string
  sex: 'female' | 'male' | 'unknown' | null
  status: 'active' | 'sold' | 'dead'
}

export interface WorkflowBatchOption {
  id: string
  label: string
  species: string
  purpose: string
  currentCount: number
}

export interface WorkflowItemOption {
  id: string
  name: string
  category: string
  unit: string
  quantityOnHand: number
  isActive: boolean
}

export interface ProductionRecord {
  id: string
  farmId: string
  itemId: string
  itemName: string
  unit: string
  quantity: string
  recordedOn: string
  animalId: string | null
  batchId: string | null
  sourceLabel: string
  notes: string | null
}

export interface ProductionInput {
  itemId: string
  quantity: string
  recordedOn: string
  animalId: string | null
  batchId: string | null
  notes: string | null
}

export interface HealthRecord {
  id: string
  farmId: string
  animalId: string | null
  batchId: string | null
  targetLabel: string
  eventType: HealthEventType
  recordedOn: string
  description: string
  medicineItemId: string | null
  medicineName: string | null
  quantity: string | null
  medicineUnit: string | null
  notes: string | null
}

export interface HealthEventInput {
  animalId: string | null
  batchId: string | null
  eventType: HealthEventType
  recordedOn: string
  description: string
  medicineItemId: string | null
  quantity: string | null
  notes: string | null
}

export interface BreedingEvent {
  id: string
  farmId: string
  damId: string
  damLabel: string
  sireId: string | null
  sireLabel: string | null
  eventType: BreedingEventType
  eventDate: string
  result: 'pregnant' | 'not_pregnant' | 'unknown' | null
  expectedDueDate: string | null
  notes: string | null
}

export interface BreedingEventInput {
  damId: string
  sireId: string | null
  eventType: BreedingEventType
  eventDate: string
  result: 'pregnant' | 'not_pregnant' | 'unknown' | ''
  expectedDueDate: string | null
  notes: string | null
}

export interface FarmTask {
  id: string
  farmId: string
  title: string
  description: string | null
  dueOn: string | null
  status: 'open' | 'done'
  completedAt: string | null
  createdAt: string
}

export interface FarmTaskInput {
  title: string
  description: string | null
  dueOn: string | null
}

export interface Counterparty {
  id: string
  farmId: string
  role: CounterpartyRole
  name: string
  phone: string | null
  email: string | null
  address: string | null
}

export interface CounterpartyInput {
  role: CounterpartyRole
  name: string
  phone: string | null
  email: string | null
  address: string | null
}

export interface ExpenseRecord {
  id: string
  farmId: string
  category: ExpenseCategory
  amount: string
  spentOn: string
  description: string
  supplierId: string | null
  supplierName: string | null
  paidAmount: string
  balanceAmount: string
  createdAt: string
}

export interface ExpensePayment {
  id: string
  expenseId: string
  amount: string
  paidOn: string
  method: PaymentMethod | null
  reference: string | null
}

export interface ExpenseInput {
  supplierId: string | null
  category: ExpenseCategory
  amount: string
  spentOn: string
  description: string
}

export interface ExpensePaymentInput {
  amount: string
  paidOn: string
  method: PaymentMethod | ''
  reference: string | null
}

export interface ReportData {
  sales: { id: string; soldOn: string; totalAmount: string; paidAmount: string; balanceAmount: string }[]
  purchases: { id: string; purchasedOn: string; totalAmount: string; paidAmount: string; balanceAmount: string }[]
  expenses: { id: string; spentOn: string; category: ExpenseCategory; amount: string; paidAmount: string; balanceAmount: string }[]
  payments: { id: string; paidOn: string; amount: string; targetType: PaymentTarget }[]
  inventory: { id: string; name: string; category: string; unit: string; quantityOnHand: string; reorderLevel: string | null }[]
  animals: { id: string; species: string; status: 'active' | 'sold' | 'dead' }[]
  poultry: { id: string; species: string; purpose: string; currentCount: string }[]
  production: { id: string; itemName: string; unit: string; quantity: string; recordedOn: string }[]
}

export interface WorkflowData {
  production: ProductionRecord[]
  health: HealthRecord[]
  breeding: BreedingEvent[]
  tasks: FarmTask[]
  counterparties: Counterparty[]
  expenses: ExpenseRecord[]
  expensePayments: ExpensePayment[]
  animals: WorkflowAnimalOption[]
  batches: WorkflowBatchOption[]
  items: WorkflowItemOption[]
  report: ReportData | null
}

export const emptyWorkflowData: WorkflowData = {
  production: [],
  health: [],
  breeding: [],
  tasks: [],
  counterparties: [],
  expenses: [],
  expensePayments: [],
  animals: [],
  batches: [],
  items: [],
  report: null,
}

export interface DemoWorkflowStore {
  data: WorkflowData
  saveProduction: (input: ProductionInput, requestId: string) => Promise<string>
  saveHealthEvent: (input: HealthEventInput, requestId: string) => Promise<string>
  saveBreedingEvent: (input: BreedingEventInput) => Promise<string>
  saveTask: (input: FarmTaskInput, taskId?: string) => Promise<string>
  setTaskStatus: (taskId: string, status: 'open' | 'done') => Promise<void>
  deleteTask: (taskId: string) => Promise<void>
  saveCounterparty: (input: CounterpartyInput, counterpartyId?: string) => Promise<string>
  saveExpense: (input: ExpenseInput, requestId: string) => Promise<string>
  recordExpensePayment: (expenseId: string, input: ExpensePaymentInput, requestId: string) => Promise<string>
}
