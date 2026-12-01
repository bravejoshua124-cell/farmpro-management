import { describe, expect, it } from 'vitest'
import {
  calculatePurchaseLineTotal,
  calculatePurchaseTotal,
  filterPurchases,
  formatPurchaseMoney,
  formatPurchaseQuantity,
  getPurchasePaymentStatus,
  sortPurchases,
  summarizePurchases,
} from './purchaseUtils'
import type { PurchaseRecord } from './model/purchaseTypes'

const records: PurchaseRecord[] = [
  {
    id: 'purchase-a',
    farmId: 'farm-1',
    supplierId: 'supplier-a',
    supplierName: 'Kijani Supplies',
    purchasedOn: '2026-03-10',
    reference: 'GR-010',
    notes: null,
    createdAt: '2026-03-10T10:00:00Z',
    lineCount: 2,
    totalAmount: '3000',
    paidAmount: '1000',
    balanceAmount: '2000',
    paymentStatus: 'partial',
  },
  {
    id: 'purchase-b',
    farmId: 'farm-1',
    supplierId: null,
    supplierName: null,
    purchasedOn: '2026-03-08',
    reference: null,
    notes: null,
    createdAt: '2026-03-08T10:00:00Z',
    lineCount: 1,
    totalAmount: '1200',
    paidAmount: '1200',
    balanceAmount: '0',
    paymentStatus: 'settled',
  },
]

describe('purchase calculations and filters', () => {
  it('uses whole-unit rounding for each purchase line before summing', () => {
    expect(calculatePurchaseLineTotal('1.5', '101')).toBe(152n)
    expect(calculatePurchaseTotal([
      { quantity: '1.5', unitCost: '101' },
      { quantity: '2', unitCost: '100' },
    ])).toBe(352n)
  })

  it('formats currency without fractional digits and retains quantity precision', () => {
    expect(formatPurchaseMoney('1200', 'KES')).toContain('1,200')
    expect(formatPurchaseQuantity('1.500')).toBe('1.5')
  })

  it('derives payment status and aggregate balances using integer amounts', () => {
    expect(getPurchasePaymentStatus('3000', '1000', '2000')).toBe('partial')
    expect(summarizePurchases(records)).toEqual({
      purchaseCount: 2,
      totalAmount: '4200',
      paidAmount: '2200',
      balanceAmount: '2000',
    })
  })

  it('filters by supplier, walk-in, status, date, and reference text', () => {
    expect(filterPurchases(records, {
      search: 'gr-010',
      supplierId: 'supplier-a',
      status: 'partial',
      dateFrom: '2026-03-01',
      dateTo: '2026-03-10',
    }).map((purchase) => purchase.id)).toEqual(['purchase-a'])
    expect(filterPurchases(records, {
      search: '',
      supplierId: 'walk-in',
      status: 'settled',
      dateFrom: '',
      dateTo: '',
    }).map((purchase) => purchase.id)).toEqual(['purchase-b'])
  })

  it('sorts by authoritative whole-unit totals', () => {
    expect(sortPurchases(records, 'total-high').map((purchase) => purchase.id))
      .toEqual(['purchase-a', 'purchase-b'])
    expect(sortPurchases(records, 'oldest').map((purchase) => purchase.id))
      .toEqual(['purchase-b', 'purchase-a'])
  })
})
