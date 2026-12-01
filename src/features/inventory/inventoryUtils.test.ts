import { describe, expect, it } from 'vitest'
import {
  calculateStockBalance,
  getInventoryStockStatus,
  projectStockBalance,
} from './inventoryUtils'
import type { InventoryMovement } from './model/inventoryTypes'

const movements: InventoryMovement[] = [
  {
    id: 'receipt-1',
    itemId: 'item-1',
    type: 'receipt',
    date: '2026-03-01',
    quantityDelta: 12.5,
    sourceLabel: 'Purchase receipt',
    details: null,
    createdAt: null,
    reversesAdjustmentId: null,
  },
  {
    id: 'use-1',
    itemId: 'item-1',
    type: 'consumption',
    date: '2026-03-02',
    quantityDelta: -3.25,
    sourceLabel: 'Stock use',
    details: null,
    createdAt: null,
    reversesAdjustmentId: null,
  },
]

describe('inventory balance helpers', () => {
  it('derives balances from movement deltas and rounds to supported precision', () => {
    expect(calculateStockBalance(movements)).toBe(9.25)
    expect(projectStockBalance(1.005, -0.005)).toBe(1)
  })

  it('distinguishes retired, empty, low, and adequate stock', () => {
    expect(getInventoryStockStatus({ isActive: false, quantityOnHand: 5, reorderLevel: 10 })).toBe('retired')
    expect(getInventoryStockStatus({ isActive: true, quantityOnHand: 0, reorderLevel: 10 })).toBe('out')
    expect(getInventoryStockStatus({ isActive: true, quantityOnHand: 9.5, reorderLevel: 10 })).toBe('low')
    expect(getInventoryStockStatus({ isActive: true, quantityOnHand: 10, reorderLevel: 10 })).toBe('in-stock')
  })
})
