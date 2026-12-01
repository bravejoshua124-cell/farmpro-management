import { describe, expect, it } from 'vitest'
import {
  inventoryAdjustmentFormSchema,
  inventoryConsumptionFormSchema,
  inventoryItemFormSchema,
} from './inventoryFormSchema'

describe('inventory item validation', () => {
  const validItem = {
    name: 'Layer feed',
    category: 'feed',
    unit: 'kg',
    reorderLevel: '10',
  }

  it('requires a supported category and unit and a non-negative minimum level', () => {
    expect(inventoryItemFormSchema.safeParse(validItem).success).toBe(true)
    expect(inventoryItemFormSchema.safeParse({ ...validItem, name: ' ' }).success).toBe(false)
    expect(inventoryItemFormSchema.safeParse({ ...validItem, category: 'livestock' }).success).toBe(false)
    expect(inventoryItemFormSchema.safeParse({ ...validItem, unit: 'ton' }).success).toBe(false)
    expect(inventoryItemFormSchema.safeParse({ ...validItem, reorderLevel: '-1' }).success).toBe(false)
    expect(inventoryItemFormSchema.safeParse({ ...validItem, reorderLevel: '1.2345' }).success).toBe(false)
  })
})

describe('inventory movement validation', () => {
  it('keeps projected stock non-negative and requires an adjustment reason', () => {
    const schema = inventoryAdjustmentFormSchema(2)
    const valid = { quantityChange: '-2', adjustedOn: '2026-03-10', reason: 'Physical count' }

    expect(schema.safeParse(valid).success).toBe(true)
    expect(schema.safeParse({ ...valid, quantityChange: '-2.001' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, quantityChange: '0' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, reason: '  ' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, adjustedOn: '2026-02-30' }).success).toBe(false)
  })

  it('validates available quantity, medicine restrictions, and selected farm source', () => {
    const schema = inventoryConsumptionFormSchema(4, 'feed')
    const valid = {
      quantity: '2.5',
      consumedOn: '2026-03-10',
      sourceType: 'batch',
      animalId: '',
      batchId: 'batch-1',
      notes: '',
    }

    expect(schema.safeParse(valid).success).toBe(true)
    expect(schema.safeParse({ ...valid, quantity: '4.001' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, quantity: '1.1234' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, batchId: '' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, animalId: 'animal-1' }).success).toBe(false)
    expect(inventoryConsumptionFormSchema(4, 'medicine').safeParse(valid).success).toBe(false)
  })
})
