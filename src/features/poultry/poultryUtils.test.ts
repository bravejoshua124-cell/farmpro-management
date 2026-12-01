import { describe, expect, it } from 'vitest'
import { deriveCurrentBirdCount, getPoultryStatus, poultryEventInput } from './poultryUtils'

describe('poultry count and event helpers', () => {
  it('derives current birds from the starting count, count events, and sales', () => {
    expect(deriveCurrentBirdCount(250, [-2, 5], 8)).toBe(245)
    expect(getPoultryStatus(1)).toBe('in-flock')
    expect(getPoultryStatus(0)).toBe('depleted')
  })

  it('rejects invalid projected counts', () => {
    expect(() => deriveCurrentBirdCount(10, [-4], 7)).toThrow('invalid bird count')
    expect(() => deriveCurrentBirdCount(10, [0.5], 0)).toThrow('invalid bird count')
  })

  it('converts user-facing positive loss amounts into signed database changes', () => {
    expect(poultryEventInput({
      eventType: 'death',
      quantity: 3,
      direction: 'increase',
      eventDate: '2026-11-20',
      reason: '',
    }).quantityChange).toBe(-3)
    expect(poultryEventInput({
      eventType: 'adjustment',
      quantity: 4,
      direction: 'increase',
      eventDate: '2026-11-20',
      reason: 'Corrected count',
    }).quantityChange).toBe(4)
  })
})
