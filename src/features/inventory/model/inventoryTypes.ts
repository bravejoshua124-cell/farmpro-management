export const inventoryCategories = ['feed', 'medicine', 'supplies', 'product', 'other'] as const
export const inventoryUnits = ['kg', 'g', 'l', 'ml', 'unit', 'bag', 'bale', 'tray', 'dozen'] as const

export type InventoryCategory = typeof inventoryCategories[number]
export type InventoryUnit = typeof inventoryUnits[number]
export type InventoryMovementType = 'receipt' | 'production' | 'adjustment' | 'consumption' | 'sale'
export type InventoryStockStatus = 'in-stock' | 'low' | 'out' | 'retired'
export type InventorySort = 'name' | 'stock-low' | 'stock-high' | 'updated'

export interface InventoryItemRecord {
  id: string
  farmId: string
  name: string
  category: InventoryCategory
  unit: InventoryUnit
  reorderLevel: number | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface InventoryItem extends InventoryItemRecord {
  quantityOnHand: number
  stockStatus: InventoryStockStatus
}

export interface InventoryItemInput {
  name: string
  category: InventoryCategory
  unit: InventoryUnit
  reorderLevel: number | null
}

export interface InventoryMovement {
  id: string
  itemId: string
  type: InventoryMovementType
  date: string
  quantityDelta: number
  sourceLabel: string
  details: string | null
  createdAt: string | null
  reversesAdjustmentId: string | null
}

export interface InventoryItemHistory {
  movements: InventoryMovement[]
  hasHistory: boolean
}

export interface InventorySourceOption {
  id: string
  label: string
}

export interface InventoryConsumptionSources {
  animals: InventorySourceOption[]
  batches: InventorySourceOption[]
}

export interface InventoryAdjustmentInput {
  quantityChange: number
  adjustedOn: string
  reason: string
  reversesAdjustmentId: string | null
}

export interface InventoryConsumptionInput {
  quantity: number
  consumedOn: string
  animalId: string | null
  batchId: string | null
  notes: string | null
}

export interface DemoInventoryStore {
  items: InventoryItem[]
  saveItem: (input: InventoryItemInput, itemId?: string) => InventoryItem
  retireItem: (itemId: string) => void
  canChangeClassification: (itemId: string) => boolean
  getHistory: (itemId: string) => InventoryItemHistory
  recordAdjustment: (
    itemId: string,
    input: InventoryAdjustmentInput,
    requestId: string,
  ) => string
  recordConsumption: (
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => string
  recordHealthMedicineConsumption: (
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => string
  recordSale: (
    itemId: string,
    quantity: number,
    soldOn: string,
    reference: string | null,
    requestId: string,
  ) => string
  recordPurchase: (
    itemId: string,
    quantity: number,
    purchasedOn: string,
    reference: string | null,
    requestId: string,
  ) => string
  recordProduction: (
    itemId: string,
    quantity: number,
    recordedOn: string,
    sourceLabel: string,
    requestId: string,
  ) => string
}
