import { describe, expect, it } from 'vitest'
import { purchaseFormSchema, purchasePaymentFormSchema } from './purchaseFormSchema'

const line = { itemId: 'item-1', quantity: '2.125', unitCost: '12500' }

describe('purchase form validation', () => {
  it('accepts multiple inventory lines, optional suppliers, and whole-unit costs', () => {
    expect(purchaseFormSchema.safeParse({
      supplierId: '',
      purchasedOn: '2026-03-10',
      reference: '',
      notes: '',
      lines: [line, { ...line, itemId: 'item-2', quantity: '1' }],
    }).success).toBe(true)
  })

  it.each(['0', '-1', '1.0001', '1000000000'])('rejects invalid quantities: %s', (quantity) => {
    expect(purchaseFormSchema.safeParse({
      supplierId: '',
      purchasedOn: '2026-03-10',
      reference: '',
      notes: '',
      lines: [{ ...line, quantity }],
    }).success).toBe(false)
  })

  it('rejects invalid dates, fractional costs, and empty line collections', () => {
    const base = {
      supplierId: '',
      purchasedOn: '2026-02-30',
      reference: '',
      notes: '',
      lines: [line],
    }
    expect(purchaseFormSchema.safeParse(base).success).toBe(false)
    expect(purchaseFormSchema.safeParse({
      ...base,
      purchasedOn: '2026-03-10',
      lines: [{ ...line, unitCost: '10.5' }],
    }).success).toBe(false)
    expect(purchaseFormSchema.safeParse({
      ...base,
      purchasedOn: '2026-03-10',
      lines: [],
    }).success).toBe(false)
  })

  it('requires a positive whole-unit supplier payment and valid payment date', () => {
    expect(purchasePaymentFormSchema.safeParse({
      amount: '1000',
      paidOn: '2026-03-10',
      method: 'cash',
      reference: '',
    }).success).toBe(true)
    expect(purchasePaymentFormSchema.safeParse({
      amount: '0',
      paidOn: '2026-03-10',
      method: '',
      reference: '',
    }).success).toBe(false)
    expect(purchasePaymentFormSchema.safeParse({
      amount: '1.2',
      paidOn: 'not-a-date',
      method: '',
      reference: '',
    }).success).toBe(false)
  })
})
