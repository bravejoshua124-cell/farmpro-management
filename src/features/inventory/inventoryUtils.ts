import type {
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  InventorySort,
  InventoryStockStatus,
} from './model/inventoryTypes'

export const inventoryCategoryLabels = {
  feed: 'Feed',
  medicine: 'Medicine',
  supplies: 'Supplies',
  product: 'Product',
  other: 'Other',
} as const

export const inventoryMovementLabels: Record<InventoryMovementType, string> = {
  receipt: 'Purchase receipt',
  production: 'Production',
  adjustment: 'Stock adjustment',
  consumption: 'Stock use',
  sale: 'Product sale',
}

export const inventoryStockLabels: Record<InventoryStockStatus, string> = {
  'in-stock': 'In stock',
  low: 'Low stock',
  out: 'Out of stock',
  retired: 'Retired',
}

export function getInventoryStockStatus(item: Pick<InventoryItem, 'isActive' | 'quantityOnHand' | 'reorderLevel'>): InventoryStockStatus {
  if (!item.isActive) return 'retired'
  if (item.quantityOnHand <= 0) return 'out'
  if (item.reorderLevel !== null && item.quantityOnHand < item.reorderLevel) return 'low'
  return 'in-stock'
}

export function calculateStockBalance(movements: InventoryMovement[]) {
  const balance = movements.reduce((total, movement) => total + movement.quantityDelta, 0)
  return Math.round(balance * 1000) / 1000
}

export function projectStockBalance(currentBalance: number, quantityChange: number) {
  return Math.round((currentBalance + quantityChange) * 1000) / 1000
}

export function formatInventoryQuantity(value: number, unit?: string) {
  const amount = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 3,
    minimumFractionDigits: 0,
  }).format(value)
  return unit ? `${amount} ${unit}` : amount
}

export function formatInventoryDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day))
}

export function sortInventoryItems(items: InventoryItem[], sortBy: InventorySort) {
  return [...items].sort((left, right) => {
    if (sortBy === 'stock-low') {
      return left.quantityOnHand - right.quantityOnHand || left.name.localeCompare(right.name)
    }
    if (sortBy === 'stock-high') {
      return right.quantityOnHand - left.quantityOnHand || left.name.localeCompare(right.name)
    }
    if (sortBy === 'updated') {
      return right.updatedAt.localeCompare(left.updatedAt) || left.name.localeCompare(right.name)
    }
    return left.name.localeCompare(right.name)
  })
}

export function sortInventoryMovements(movements: InventoryMovement[], ascending = false) {
  return [...movements].sort((left, right) => {
    const dateOrder = left.date.localeCompare(right.date)
    if (dateOrder !== 0) return ascending ? dateOrder : -dateOrder
    const createdOrder = (left.createdAt ?? '').localeCompare(right.createdAt ?? '')
    return ascending ? createdOrder : -createdOrder
  })
}
