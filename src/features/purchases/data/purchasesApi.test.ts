import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  createPurchase,
  getPurchaseDetails,
  getPurchasesOverview,
  recordPurchasePayment,
} from './purchasesApi'

const farmId = 'c8a9c1ac-cddb-42e5-a3f1-a9f62aa83d19'
const purchaseId = 'f7bb8498-fbd9-44f9-bf35-b271b0dfb692'
let clientNumber = 0

function createTestClient(fetcher: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'test-publishable-key', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
      storageKey: `purchases-test-${clientNumber++}`,
    },
    global: { fetch: fetcher },
  })
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('purchases API', () => {
  it('scopes overview reads to the farm and uses authoritative totals and balances', async () => {
    const urls: string[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = new URL(String(request))
      urls.push(url.toString())
      const table = url.pathname.split('/').pop()
      const rows: Record<string, unknown[]> = {
        purchases: [{
          id: purchaseId,
          farm_id: farmId,
          supplier_id: 'supplier-1',
          purchased_on: '2026-03-10',
          reference: 'GR-010',
          notes: null,
          created_at: '2026-03-10T10:00:00Z',
        }],
        purchase_totals: [{ purchase_id: purchaseId, total_amount: '3000' }],
        payment_balances: [{
          target_id: purchaseId,
          total_amount: '3000',
          paid_amount: '1000',
          balance_amount: '2000',
        }],
        counterparties: [{ id: 'supplier-1', name: 'Kijani Supplies', role: 'supplier' }],
        purchase_lines: [{ purchase_id: purchaseId }, { purchase_id: purchaseId }],
        inventory_items: [{
          id: 'item-1',
          farm_id: farmId,
          name: 'Layer feed',
          category: 'feed',
          unit: 'kg',
          is_active: true,
        }],
      }
      return jsonResponse(rows[table ?? ''] ?? [])
    })

    const result = await getPurchasesOverview(createTestClient(fetcher), farmId)

    expect(result.purchases[0]).toMatchObject({
      id: purchaseId,
      supplierName: 'Kijani Supplies',
      totalAmount: '3000',
      paidAmount: '1000',
      balanceAmount: '2000',
      paymentStatus: 'partial',
      lineCount: 2,
    })
    expect(result.options).toEqual({
      suppliers: [{ id: 'supplier-1', name: 'Kijani Supplies' }],
      items: [{ id: 'item-1', name: 'Layer feed', unit: 'kg' }],
    })
    expect(urls.every((url) => new URL(url).searchParams.get('farm_id') === `eq.${farmId}`)).toBe(true)
    expect(urls.some((url) => new URL(url).searchParams.get('target_type') === 'eq.purchase')).toBe(true)
  })

  it('maps purchase lines, supplier, and payments from farm-scoped records', async () => {
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = new URL(String(request))
      const table = url.pathname.split('/').pop()
      if (table === 'purchases') return jsonResponse({
        id: purchaseId,
        farm_id: farmId,
        supplier_id: 'supplier-1',
        purchased_on: '2026-03-10',
        reference: 'GR-010',
        notes: 'Feed delivery',
        created_at: '2026-03-10T10:00:00Z',
      })
      if (table === 'purchase_lines') return jsonResponse([{
        id: 'line-1',
        purchase_id: purchaseId,
        item_id: 'item-1',
        quantity: '2.5',
        unit_cost: '1200',
      }])
      if (table === 'payments') return jsonResponse([{
        id: 'payment-1',
        amount: '1000',
        paid_on: '2026-03-11',
        method: 'cash',
        reference: 'RC-10',
      }])
      if (table === 'purchase_totals') return jsonResponse({
        purchase_id: purchaseId,
        total_amount: '3000',
      })
      if (table === 'payment_balances') return jsonResponse({
        target_id: purchaseId,
        total_amount: '3000',
        paid_amount: '1000',
        balance_amount: '2000',
      })
      if (table === 'inventory_items') return jsonResponse([{
        id: 'item-1',
        name: 'Layer feed',
        unit: 'kg',
      }])
      if (table === 'counterparties') return jsonResponse({
        id: 'supplier-1',
        name: 'Kijani Supplies',
        role: 'supplier',
      })
      return jsonResponse([])
    })

    const detail = await getPurchaseDetails(createTestClient(fetcher), farmId, purchaseId)

    expect(detail).toMatchObject({
      supplierName: 'Kijani Supplies',
      totalAmount: '3000',
      paymentStatus: 'partial',
      lines: [{
        itemName: 'Layer feed',
        unit: 'kg',
        quantity: '2.5',
        unitCost: '1200',
      }],
      payments: [{ amount: '1000', method: 'cash', reference: 'RC-10' }],
    })
    expect(fetcher.mock.calls.every(([request]) => (
      new URL(String(request)).searchParams.get('farm_id') === `eq.${farmId}`
    ))).toBe(true)
  })

  it('uses only atomic purchase and supplier-payment RPCs with stable request IDs', async () => {
    const calls: { url: string; method: string; body: Record<string, unknown> }[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(request),
        method: init?.method ?? 'GET',
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      })
      return jsonResponse(calls.length === 1 ? purchaseId : 'payment-id')
    })
    const client = createTestClient(fetcher)

    await createPurchase(client, farmId, 'purchase-request', {
      supplierId: null,
      purchasedOn: '2026-03-10',
      reference: 'GR-010',
      notes: null,
      lines: [{ itemId: 'item-1', quantity: '2.5', unitCost: '1200' }],
    })
    await recordPurchasePayment(client, farmId, purchaseId, 'payment-request', {
      amount: '3000',
      paidOn: '2026-03-11',
      method: 'mobile_money',
      reference: null,
    })

    expect(calls[0]?.url).toContain('/rpc/create_purchase')
    expect(calls[0]?.method).toBe('POST')
    expect(calls[0]?.body).toMatchObject({
      p_farm_id: farmId,
      p_request_id: 'purchase-request',
      p_supplier_id: null,
      p_lines: [{ item_id: 'item-1', quantity: '2.5', unit_cost: '1200' }],
    })
    expect(calls[1]?.url).toContain('/rpc/record_payment')
    expect(calls[1]?.body).toMatchObject({
      p_farm_id: farmId,
      p_request_id: 'payment-request',
      p_sale_id: null,
      p_purchase_id: purchaseId,
      p_expense_id: null,
      p_amount: '3000',
      p_method: 'mobile_money',
    })
    expect(calls.every((call) => call.url.includes('/rpc/'))).toBe(true)
  })

  it('marks a missing RPC response as an unknown outcome safe for same-request retry', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('network unavailable')
    })
    await expect(createPurchase(createTestClient(fetcher), farmId, 'request-1', {
      supplierId: null,
      purchasedOn: '2026-03-10',
      reference: null,
      notes: null,
      lines: [{ itemId: 'item-1', quantity: '1', unitCost: '100' }],
    })).rejects.toMatchObject({
      outcomeUnknown: true,
      retrySameRequestOnly: true,
    })
  })
})
