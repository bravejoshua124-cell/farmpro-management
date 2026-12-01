import { describe, expect, it } from 'vitest'
import {
  breedingEventSchema,
  counterpartySchema,
  expensePaymentSchema,
  expenseSchema,
  healthEventSchema,
  productionSchema,
  taskSchema,
} from './workflowSchemas'

describe('remaining workflow validation', () => {
  it('requires production quantities and exactly one source', () => {
    const base = { itemId: 'item', quantity: '2.125', recordedOn: '2026-11-27', animalId: 'animal', batchId: '', notes: '' }
    expect(productionSchema.safeParse(base).success).toBe(true)
    expect(productionSchema.safeParse({ ...base, animalId: '', batchId: '' }).success).toBe(false)
    expect(productionSchema.safeParse({ ...base, batchId: 'batch' }).success).toBe(false)
    expect(productionSchema.safeParse({ ...base, quantity: '1.0001' }).success).toBe(false)
  })

  it('only accepts medicine with a treatment or vaccination quantity', () => {
    const base = {
      animalId: '',
      batchId: 'batch',
      eventType: 'treatment' as const,
      recordedOn: '2026-11-27',
      description: 'Treat flock',
      medicineItemId: 'medicine',
      quantity: '0.5',
      notes: '',
    }
    expect(healthEventSchema.safeParse(base).success).toBe(true)
    expect(healthEventSchema.safeParse({ ...base, eventType: 'checkup' }).success).toBe(false)
    expect(healthEventSchema.safeParse({ ...base, medicineItemId: '', quantity: '0.5' }).success).toBe(false)
    expect(healthEventSchema.safeParse({ ...base, eventType: 'death', animalId: '', batchId: 'batch' }).success).toBe(false)
  })

  it('validates breeding-specific result and dates', () => {
    const base = {
      damId: 'dam',
      sireId: 'sire',
      eventType: 'pregnancy_check' as const,
      eventDate: '2026-11-27',
      result: 'pregnant' as const,
      expectedDueDate: '2027-04-01',
      notes: '',
    }
    expect(breedingEventSchema.safeParse(base).success).toBe(true)
    expect(breedingEventSchema.safeParse({ ...base, result: '' }).success).toBe(false)
    expect(breedingEventSchema.safeParse({ ...base, sireId: 'dam' }).success).toBe(false)
    expect(breedingEventSchema.safeParse({ ...base, expectedDueDate: '2026-11-26' }).success).toBe(false)
  })

  it('matches task and counterparty fields supported by the schema', () => {
    expect(taskSchema.safeParse({ title: 'Review feed', description: '', dueOn: '' }).success).toBe(true)
    expect(taskSchema.safeParse({ title: ' ', description: '', dueOn: '' }).success).toBe(false)
    expect(counterpartySchema.safeParse({ role: 'supplier', name: 'Feed store', phone: '', email: 'bad', address: '' }).success).toBe(false)
    expect(counterpartySchema.safeParse({ role: 'both', name: 'Feed store', phone: '', email: '', address: '' }).success).toBe(true)
  })

  it('requires whole positive currency units for expenses and payments', () => {
    const expense = { supplierId: '', category: 'labor' as const, amount: '100', spentOn: '2026-11-27', description: 'Work' }
    expect(expenseSchema.safeParse(expense).success).toBe(true)
    expect(expenseSchema.safeParse({ ...expense, amount: '10.5' }).success).toBe(false)
    expect(expensePaymentSchema.safeParse({ amount: '50', paidOn: '2026-11-27', method: 'cash', reference: '' }).success).toBe(true)
    expect(expensePaymentSchema.safeParse({ amount: '0', paidOn: '2026-11-27', method: '', reference: '' }).success).toBe(false)
  })
})
