import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  createSale,
  getSaleDetails,
  getSalesOverview,
  recordSalePayment,
  SalesOperationOutcomeError,
} from './salesApi'

const farmId = 'c8a9c1ac-cddb-42e5-a3f1-a9f62aa83d19'
const saleId = 'f7bb8498-fbd9-44f9-bf35-b271b0dfb692'
let clientNumber = 0

function createTestClient(fetcher: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'test-publishable-key', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
      storageKey: `sales-test-${clientNumber++}`,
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

describe('sales API', () => {
  it('scopes overview reads to the authenticated farm and uses authoritative balances', async () => {
    const urls: string[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = new URL(String(request))
      urls.push(url.toString())
      const table = url.pathname.split('/').pop()
      const rows: Record<string, unknown[]> = {
        sales: [{
          id: saleId,
          farm_id: farmId,
          customer_id: null,
          sold_on: '2026-03-10',
          reference: 'SP-010',
          notes: null,
          created_at: '2026-03-10T10:00:00Z',
        }],
        sale_totals: [{ sale_id: saleId, total_amount: '3000' }],
        payment_balances: [{
          target_id: saleId,
          total_amount: '3000',
          paid_amount: '1000',
          balance_amount: '2000',
        }],
        counterparties: [],
        sale_lines: [{ sale_id: saleId }],
        inventory_items: [{
          id: 'item-1',
          farm_id: farmId,
          name: 'Egg trays',
          category: 'product',
          unit: 'tray',
          is_active: true,
        }],
        inventory_balances: [{ item_id: 'item-1', quantity_on_hand: '10' }],
        animals: [],
        animal_status: [],
        poultry_batches: [],
        poultry_batch_balances: [],
      }
      return jsonResponse(rows[table ?? ''] ?? [])
    })

    const result = await getSalesOverview(createTestClient(fetcher), farmId)

    expect(result.sales[0]).toMatchObject({
      id: saleId,
      totalAmount: '3000',
      paidAmount: '1000',
      balanceAmount: '2000',
      paymentStatus: 'partial',
      lineCount: 1,
    })
    expect(result.options.products).toEqual([{
      id: 'item-1',
      type: 'product',
      label: 'Egg trays',
      unit: 'tray',
      available: '10',
    }])
    expect(urls.every((url) => new URL(url).searchParams.get('farm_id') === `eq.${farmId}`)).toBe(true)
    expect(urls.some((url) => new URL(url).pathname.endsWith('/inventory_balances'))).toBe(true)
    expect(urls.some((url) => new URL(url).pathname.endsWith('/payment_balances'))).toBe(true)
  })

  it('maps detail lines and payments from farm-scoped records', async () => {
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = new URL(String(request))
      const table = url.pathname.split('/').pop()
      if (table === 'sales') return jsonResponse({
        id: saleId,
        farm_id: farmId,
        customer_id: 'customer-1',
        sold_on: '2026-03-10',
        reference: 'SP-010',
        notes: 'Market delivery',
        created_at: '2026-03-10T10:00:00Z',
      })
      if (table === 'sale_lines') return jsonResponse([{
        id: 'line-1',
        sale_id: saleId,
        item_id: 'item-1',
        animal_id: null,
        batch_id: null,
        quantity: '2.5',
        unit_price: '1200',
      }])
      if (table === 'payments') return jsonResponse([{
        id: 'payment-1',
        amount: '1000',
        paid_on: '2026-03-11',
        method: 'cash',
        reference: 'RC-10',
      }])
      if (table === 'sale_totals') return jsonResponse({ sale_id: saleId, total_amount: '3000' })
      if (table === 'payment_balances') return jsonResponse({
        target_id: saleId,
        total_amount: '3000',
        paid_amount: '1000',
        balance_amount: '2000',
      })
      if (table === 'inventory_items') return jsonResponse([{ id: 'item-1', name: 'Egg trays', unit: 'tray' }])
      if (table === 'counterparties') return jsonResponse({ id: 'customer-1', name: 'Kintu Stores' })
      return jsonResponse([])
    })

    const detail = await getSaleDetails(createTestClient(fetcher), farmId, saleId)

    expect(detail).toMatchObject({
      customerName: 'Kintu Stores',
      totalAmount: '3000',
      paymentStatus: 'partial',
      lines: [{
        sourceType: 'product',
        sourceLabel: 'Egg trays',
        unit: 'tray',
        quantity: '2.5',
        unitPrice: '1200',
      }],
      payments: [{ amount: '1000', method: 'cash', reference: 'RC-10' }],
    })
    expect(fetcher.mock.calls.every(([request]) => new URL(String(request)).searchParams.get('farm_id') === `eq.${farmId}`)).toBe(true)
  })

  it('uses the atomic sale and payment RPCs with whole-unit inputs and request IDs', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(request),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      })
      return jsonResponse(calls.length === 1 ? saleId : 'payment-id')
    })
    const client = createTestClient(fetcher)

    await createSale(client, farmId, 'sale-request', {
      customerId: null,
      soldOn: '2026-03-10',
      reference: 'SP-010',
      notes: null,
      lines: [{
        sourceType: 'batch',
        sourceId: 'batch-1',
        quantity: '2',
        unitPrice: '45000',
      }],
    })
    await recordSalePayment(client, farmId, saleId, 'payment-request', {
      amount: '90000',
      paidOn: '2026-03-11',
      method: 'mobile_money',
      reference: null,
    })

    expect(calls[0]?.url).toContain('/rpc/create_sale')
    expect(calls[0]?.body).toMatchObject({
      p_farm_id: farmId,
      p_request_id: 'sale-request',
      p_customer_id: null,
      p_lines: [{
        item_id: null,
        animal_id: null,
        batch_id: 'batch-1',
        quantity: '2',
        unit_price: '45000',
      }],
    })
    expect(calls[1]?.url).toContain('/rpc/record_payment')
    expect(calls[1]?.body).toMatchObject({
      p_farm_id: farmId,
      p_request_id: 'payment-request',
      p_sale_id: saleId,
      p_purchase_id: null,
      p_expense_id: null,
      p_amount: '90000',
      p_method: 'mobile_money',
    })
  })

  it('preserves same-request retry guidance when the RPC response is unknown', async () => {
    const client = createTestClient(vi.fn(async () => {
      throw new Error('Network unavailable')
    }))
    await expect(createSale(client, farmId, 'retry-this', {
      customerId: null,
      soldOn: '2026-03-10',
      reference: null,
      notes: null,
      lines: [{ sourceType: 'animal', sourceId: 'animal-1', quantity: '1', unitPrice: '0' }],
    })).rejects.toMatchObject({
      name: 'SalesOperationOutcomeError',
      outcomeUnknown: true,
      retrySameRequestOnly: true,
    })

    const rejected = createTestClient(vi.fn(async () => jsonResponse({
      code: '22023',
      message: 'sale quantity must be positive',
    }, 400)))
    let failure: unknown
    try {
      await recordSalePayment(rejected, farmId, saleId, 'known-rejection', {
        amount: '1',
        paidOn: '2026-03-10',
        method: '',
        reference: null,
      })
    } catch (cause) {
      failure = cause
    }
    expect(failure).toBeInstanceOf(SalesOperationOutcomeError)
    expect(failure).toMatchObject({ outcomeUnknown: false, retrySameRequestOnly: false })
  })
})
