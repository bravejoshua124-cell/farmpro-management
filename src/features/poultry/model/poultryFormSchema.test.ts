import { describe, expect, it } from 'vitest'
import { createPoultryEventSchema, poultryBatchFormSchema } from './poultryFormSchema'

describe('poultry batch validation', () => {
  const validBatch = {
    species: 'chicken',
    purpose: 'eggs',
    batchName: 'Layer house 1',
    acquiredOn: '2026-02-01',
    initialCount: '250',
  }

  it('requires a supported type, purpose, date, and positive whole starting count', () => {
    expect(poultryBatchFormSchema.safeParse(validBatch).success).toBe(true)
    expect(poultryBatchFormSchema.safeParse({ ...validBatch, initialCount: '0' }).success).toBe(false)
    expect(poultryBatchFormSchema.safeParse({ ...validBatch, initialCount: '2.5' }).success).toBe(false)
    expect(poultryBatchFormSchema.safeParse({ ...validBatch, species: 'goose' }).success).toBe(false)
    expect(poultryBatchFormSchema.safeParse({ ...validBatch, purpose: '' }).success).toBe(false)
    expect(poultryBatchFormSchema.safeParse({ ...validBatch, initialCount: '2147483648' }).success).toBe(false)
  })

  it('normalizes an empty optional name and rejects a future acquisition date', () => {
    const result = poultryBatchFormSchema.safeParse({
      ...validBatch,
      batchName: '   ',
      acquiredOn: '2999-01-01',
    })
    expect(result.success).toBe(false)

    const noName = poultryBatchFormSchema.safeParse({ ...validBatch, batchName: '  ' })
    expect(noName.success && noName.data.batchName).toBeNull()
  })
})

describe('poultry event validation', () => {
  const eventValues = {
    eventType: 'adjustment',
    quantity: '3',
    direction: 'decrease',
    eventDate: '2026-11-20',
    reason: 'Corrected count after inspection',
  }

  it('requires a reason for adjustments and keeps the projected count non-negative', () => {
    const schema = createPoultryEventSchema(5)
    expect(schema.safeParse(eventValues).success).toBe(true)
    expect(schema.safeParse({ ...eventValues, reason: '  ' }).success).toBe(false)
    expect(createPoultryEventSchema(2).safeParse(eventValues).success).toBe(false)
  })

  it('requires positive integer additions and deaths', () => {
    const deathSchema = createPoultryEventSchema(2)
    expect(deathSchema.safeParse({ ...eventValues, eventType: 'death', quantity: '2' }).success).toBe(true)
    expect(deathSchema.safeParse({ ...eventValues, eventType: 'death', quantity: '3' }).success).toBe(false)
    expect(deathSchema.safeParse({ ...eventValues, eventType: 'addition', quantity: '0' }).success).toBe(false)
  })

  it('rejects additions that exceed the database integer range', () => {
    const result = createPoultryEventSchema(2_147_483_647).safeParse({
      ...eventValues,
      eventType: 'addition',
      quantity: '1',
    })
    expect(result.success).toBe(false)
  })
})
