import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  getInventoryItems,
  getInventoryErrorMessage,
  InventoryOperationOutcomeError,
  recordInventoryAdjustment,
  recordInventoryConsumption,
} from './inventoryApi'

const farmId = 'c8a9c1ac-cddb-42e5-a3f1-a9f62aa83d19'
const itemId = 'c1ff64a4-07a5-4e8d-b8db-f4192e64e78d'
let clientNumber = 0

function createTestClient(fetcher: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'test-publishable-key', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
      storageKey: `inventory-test-${clientNumber++}`,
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

describe('inventory API', () => {
  it('scopes item and authoritative balance reads to the farm', async () => {
    const urls: string[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request)
      urls.push(url)
      if (url.includes('/inventory_items?')) {
        return jsonResponse([{
          id: itemId,
          farm_id: farmId,
          name: 'Layer feed',
          category: 'feed',
          unit: 'kg',
          reorder_level: '80',
          is_active: true,
          created_at: '2026-03-01T10:00:00.000Z',
          updated_at: '2026-03-01T10:00:00.000Z',
        }])
      }
      return jsonResponse([{ item_id: itemId, quantity_on_hand: '72.5' }])
    })

    const items = await getInventoryItems(createTestClient(fetcher), farmId)

    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ id: itemId, farmId, quantityOnHand: 72.5, stockStatus: 'low' })
    expect(urls).toHaveLength(2)
    expect(urls.every((url) => url.includes(`farm_id=eq.${farmId}`))).toBe(true)
    expect(urls.some((url) => url.includes('/inventory_balances?'))).toBe(true)
  })

  it('records adjustments and consumption through the atomic RPCs with farm and request IDs', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(request),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      })
      return jsonResponse('movement-id')
    })
    const client = createTestClient(fetcher)

    await recordInventoryAdjustment(client, farmId, itemId, 'adjust-request', {
      quantityChange: -2,
      adjustedOn: '2026-03-10',
      reason: 'Physical count',
      reversesAdjustmentId: 'original-adjustment-id',
    })
    await recordInventoryConsumption(client, farmId, itemId, 'consume-request', {
      quantity: 3,
      consumedOn: '2026-03-11',
      animalId: null,
      batchId: 'batch-id',
      notes: 'Feed use',
    })

    expect(calls).toHaveLength(2)
    expect(calls[0]?.url).toContain('/rpc/record_inventory_adjustment')
    expect(calls[0]?.body).toMatchObject({
      p_farm_id: farmId,
      p_item_id: itemId,
      p_request_id: 'adjust-request',
      p_quantity_change: -2,
      p_reverses_adjustment_id: 'original-adjustment-id',
    })
    expect(calls[1]?.url).toContain('/rpc/record_inventory_consumption')
    expect(calls[1]?.body).toMatchObject({
      p_farm_id: farmId,
      p_item_id: itemId,
      p_request_id: 'consume-request',
      p_quantity: 3,
      p_batch_id: 'batch-id',
    })
  })

  it('requires retrying the same request after a lost response but permits correction after a database rejection', async () => {
    const lostResponse = createTestClient(vi.fn(async () => {
      throw new Error('Network unavailable')
    }))
    const input = {
      quantityChange: 1,
      adjustedOn: '2026-03-10',
      reason: 'Verified count',
      reversesAdjustmentId: null,
    }

    await expect(recordInventoryAdjustment(lostResponse, farmId, itemId, 'request-id', input))
      .rejects.toMatchObject({ outcomeUnknown: true, retrySameRequestOnly: true })

    const rejected = createTestClient(vi.fn(async () => jsonResponse({
      code: 'P0001',
      message: 'adjustment would make stock negative',
    }, 400)))
    let failure: unknown
    try {
      await recordInventoryAdjustment(rejected, farmId, itemId, 'request-id', input)
    } catch (cause) {
      failure = cause
    }
    expect(failure).toBeInstanceOf(InventoryOperationOutcomeError)
    expect(failure).toMatchObject({ outcomeUnknown: false, retrySameRequestOnly: false })
  })

  it('maps database rejection of standalone medicine consumption to treatment guidance', () => {
    expect(getInventoryErrorMessage(new Error(
      'medicine consumption requires a linked treatment or vaccination record',
    ))).toBe('Medicine use must be recorded with a treatment or vaccination.')
  })
})
