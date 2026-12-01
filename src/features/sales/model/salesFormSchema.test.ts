import { describe, expect, it } from 'vitest'
import { paymentFormSchema, saleFormSchema } from './salesFormSchema'

const validLine = {
  sourceType: 'product' as const,
  sourceId: 'item-1',
  quantity: '2.125',
  unitPrice: '12500',
}

describe('sales form validation', () => {
  it('accepts fractional product quantities and whole-unit prices', () => {
    expect(saleFormSchema.safeParse({
      customerId: '',
      soldOn: '2026-03-10',
      reference: '',
      notes: '',
      lines: [validLine],
    }).success).toBe(true)
  })

  it.each(['0', '-1', '1.0001', '1000000000'])('rejects invalid or out-of-range quantities: %s', (quantity) => {
    expect(saleFormSchema.safeParse({
      customerId: '',
      soldOn: '2026-03-10',
      reference: '',
      notes: '',
      lines: [{ ...validLine, quantity }],
    }).success).toBe(false)
  })

  it('requires a single whole animal and whole batch quantities', () => {
    const base = {
      customerId: '',
      soldOn: '2026-03-10',
      reference: '',
      notes: '',
    }
    expect(saleFormSchema.safeParse({
      ...base,
      lines: [{ ...validLine, sourceType: 'animal', quantity: '2' }],
    }).success).toBe(false)
    expect(saleFormSchema.safeParse({
      ...base,
      lines: [{ ...validLine, sourceType: 'batch', quantity: '1.5' }],
    }).success).toBe(false)
  })

  it('rejects invalid dates, fractional prices, and a sale without lines', () => {
    const base = {
      customerId: '',
      soldOn: '2026-02-30',
      reference: '',
      notes: '',
      lines: [validLine],
    }
    expect(saleFormSchema.safeParse(base).success).toBe(false)
    expect(saleFormSchema.safeParse({
      ...base,
      soldOn: '2026-03-10',
      lines: [{ ...validLine, unitPrice: '10.5' }],
    }).success).toBe(false)
    expect(saleFormSchema.safeParse({
      ...base,
      soldOn: '2026-03-10',
      lines: [],
    }).success).toBe(false)
  })

  it('requires positive whole-unit payments and a valid date', () => {
    expect(paymentFormSchema.safeParse({
      amount: '1000',
      paidOn: '2026-03-10',
      method: 'cash',
      reference: '',
    }).success).toBe(true)
    expect(paymentFormSchema.safeParse({
      amount: '0',
      paidOn: '2026-03-10',
      method: '',
      reference: '',
    }).success).toBe(false)
    expect(paymentFormSchema.safeParse({
      amount: '1.2',
      paidOn: 'not-a-date',
      method: '',
      reference: '',
    }).success).toBe(false)
  })
})
