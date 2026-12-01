import { describe, expect, it } from 'vitest'
import {
  calculateSaleLineTotal,
  calculateSaleTotal,
  filterSales,
  formatSaleMoney,
  getSalePaymentStatus,
  sortSales,
  summarizeSales,
  validateSaleSourceAvailability,
} from './salesUtils'
import type { SaleRecord, SalesOptions } from './model/salesTypes'

const sales: SaleRecord[] = [
  {
    id: 'sale-1',
    farmId: 'farm-1',
    customerId: 'customer-1',
    customerName: 'Kintu Stores',
    soldOn: '2026-03-10',
    reference: 'SP-010',
    notes: null,
    createdAt: '2026-03-10T10:00:00Z',
    lineCount: 2,
    totalAmount: '3000',
    paidAmount: '1000',
    balanceAmount: '2000',
    paymentStatus: 'partial',
  },
  {
    id: 'sale-2',
    farmId: 'farm-1',
    customerId: null,
    customerName: null,
    soldOn: '2026-03-08',
    reference: 'SP-009',
    notes: null,
    createdAt: '2026-03-08T10:00:00Z',
    lineCount: 1,
    totalAmount: '2500',
    paidAmount: '2500',
    balanceAmount: '0',
    paymentStatus: 'settled',
  },
]

describe('sales calculations and filtering', () => {
  it('matches per-line whole-unit rounding used by sale_totals', () => {
    expect(calculateSaleLineTotal('1.5', '3')).toBe(5n)
    expect(calculateSaleLineTotal('0.001', '500')).toBe(1n)
    expect(calculateSaleTotal([
      { quantity: '1.5', unitPrice: '3' },
      { quantity: '2', unitPrice: '10' },
    ])).toBe(25n)
    expect(formatSaleMoney('1234567', 'UGX')).toContain('1,234,567')
  })

  it('derives payment status and totals from whole-unit balances', () => {
    expect(getSalePaymentStatus('500', '0', '500')).toBe('unpaid')
    expect(getSalePaymentStatus('500', '1', '499')).toBe('partial')
    expect(getSalePaymentStatus('500', '500', '0')).toBe('settled')
    expect(summarizeSales(sales)).toEqual({
      saleCount: 2,
      totalAmount: '5500',
      paidAmount: '3500',
      balanceAmount: '2000',
    })
  })

  it('filters by customer/reference/status and inclusive document dates', () => {
    expect(filterSales(sales, {
      search: 'kintu',
      status: '',
      dateFrom: '2026-03-10',
      dateTo: '2026-03-10',
    }).map((sale) => sale.id)).toEqual(['sale-1'])
    expect(filterSales(sales, {
      search: '',
      status: 'settled',
      dateFrom: '',
      dateTo: '',
    }).map((sale) => sale.id)).toEqual(['sale-2'])
  })

  it('sorts monetary totals without converting large values to floating point', () => {
    expect(sortSales(sales, 'total-high').map((sale) => sale.id)).toEqual(['sale-1', 'sale-2'])
  })

  it('rejects unavailable, duplicate, or over-quantity sources before submission', () => {
    const options: SalesOptions = {
      customers: [],
      products: [{ id: 'item-1', type: 'product', label: 'Egg trays', unit: 'tray', available: '8' }],
      animals: [{ id: 'animal-1', type: 'animal', label: 'G-1', unit: null, available: '1' }],
      batches: [{ id: 'batch-1', type: 'batch', label: 'Layer flock', unit: 'birds', available: '12' }],
    }
    expect(validateSaleSourceAvailability([
      { sourceType: 'product', sourceId: 'item-1', quantity: '9', unitPrice: '1' },
      { sourceType: 'product', sourceId: 'item-1', quantity: '1', unitPrice: '1' },
      { sourceType: 'animal', sourceId: 'missing', quantity: '1', unitPrice: '1' },
    ], options).size).toBe(3)
  })
})
