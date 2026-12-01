import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  canChangeInitialCount,
  getPoultryBatches,
  PoultryEventOutcomeError,
  recordPoultryEvent,
  updatePoultryBatch,
} from './poultryApi'

const farmId = 'c8a9c1ac-cddb-42e5-a3f1-a9f62aa83d19'
const batchId = 'c1ff64a4-07a5-4e8d-b8db-f4192e64e78d'
let clientNumber = 0

function createTestClient(fetcher: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'test-publishable-key', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
      storageKey: `poultry-test-${clientNumber++}`,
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

describe('poultry API', () => {
  it('scopes batch and balance reads to the farm and uses the calculated view count', async () => {
    const urls: string[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request)
      urls.push(url)
      if (url.includes('/poultry_batches?')) {
        return jsonResponse([{
          id: batchId,
          farm_id: farmId,
          species: 'chicken',
          purpose: 'eggs',
          batch_name: 'Layer 1',
          acquired_on: '2026-01-15',
          initial_count: 250,
          created_at: '2026-01-15T10:00:00.000Z',
        }])
      }
      return jsonResponse([{ batch_id: batchId, current_count: '241' }])
    })

    const batches = await getPoultryBatches(createTestClient(fetcher), farmId)
    expect(batches[0].currentCount).toBe(241)
    expect(batches[0].initialCount).toBe(250)
    expect(urls).toHaveLength(2)
    expect(urls.every((url) => url.includes(`farm_id=eq.${farmId}`))).toBe(true)
  })

  it('loads all batches and calculated balances across API page boundaries', async () => {
    let batchPage = 0
    let balancePage = 0
    const records = Array.from({ length: 501 }, (_, index) => ({
      id: `batch-${index}`,
      farm_id: farmId,
      species: 'duck',
      purpose: 'mixed',
      batch_name: `Batch ${index}`,
      acquired_on: '2026-01-15',
      initial_count: 20,
      created_at: '2026-01-15T10:00:00.000Z',
    }))
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request)
      if (url.includes('/poultry_batches?')) {
        const page = batchPage++
        return jsonResponse(page === 0 ? records.slice(0, 500) : records.slice(500))
      }
      const page = balancePage++
      const balances = records.map((record) => ({ batch_id: record.id, current_count: 18 }))
      return jsonResponse(page === 0 ? balances.slice(0, 500) : balances.slice(500))
    })

    const batches = await getPoultryBatches(createTestClient(fetcher), farmId)
    expect(batches).toHaveLength(501)
    expect(batches[500].currentCount).toBe(18)
    expect(batchPage).toBe(2)
    expect(balancePage).toBe(2)
  })

  it('calls the atomic event RPC with the schema-defined parameters', async () => {
    const requestBodies: Record<string, unknown>[] = []
    const fetcher = vi.fn(async (_request: RequestInfo | URL, init?: RequestInit) => {
      requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return jsonResponse('aa8ca9ba-1a30-4987-9567-1ac85b9dbe04')
    })

    const eventId = await recordPoultryEvent(createTestClient(fetcher), farmId, batchId, 'request-id', {
      eventType: 'death',
      quantityChange: -3,
      eventDate: '2026-11-20',
      reason: 'Found during morning check',
    })

    expect(eventId).toBe('aa8ca9ba-1a30-4987-9567-1ac85b9dbe04')
    const [requestBody] = requestBodies
    expect(requestBody).toBeDefined()
    if (!requestBody) throw new Error('RPC request body was not captured.')
    expect(requestBody.p_farm_id).toBe(farmId)
    expect(requestBody.p_batch_id).toBe(batchId)
    expect(requestBody.p_event_type).toBe('death')
    expect(requestBody.p_quantity_change).toBe(-3)
    expect(requestBody.p_event_date).toBe('2026-11-20')
  })

  it('does not send an initial-count update after the form locks it', async () => {
    let updateBody: Record<string, unknown> | undefined
    let updateUrl = ''
    const fetcher = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      updateUrl = String(request)
      updateBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return jsonResponse({
        id: batchId,
        farm_id: farmId,
        species: 'chicken',
        purpose: 'eggs',
        batch_name: 'Layer 1 edited',
        acquired_on: '2026-01-15',
        initial_count: 250,
        created_at: '2026-01-15T10:00:00.000Z',
      })
    })

    await updatePoultryBatch(createTestClient(fetcher), farmId, batchId, {
      species: 'chicken',
      purpose: 'eggs',
      batchName: 'Layer 1 edited',
      acquiredOn: '2026-01-15',
      initialCount: 300,
    }, false)

    expect(updateBody).toBeDefined()
    expect(updateBody).not.toHaveProperty('initial_count')
    expect(updateUrl).toContain(`farm_id=eq.${farmId}`)
  })

  it('locks the initial count when event or sale history is present', async () => {
    const urls: string[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request)
      urls.push(url)
      return jsonResponse(url.includes('/poultry_batch_events?') ? [{ id: 'event-1' }] : [])
    })

    await expect(canChangeInitialCount(createTestClient(fetcher), farmId, batchId)).resolves.toBe(false)
    expect(urls).toHaveLength(2)
    expect(urls.every((url) => url.includes(`farm_id=eq.${farmId}`))).toBe(true)
  })

  it('marks a lost RPC response as uncertain so the same event request can be retried', async () => {
    const fetcher = vi.fn(async () => { throw new Error('Network unavailable') })
    let failure: unknown
    try {
      await recordPoultryEvent(createTestClient(fetcher), farmId, batchId, 'request-id', {
        eventType: 'death',
        quantityChange: -1,
        eventDate: '2026-11-20',
        reason: null,
      })
    } catch (cause) {
      failure = cause
    }

    expect(failure).toBeInstanceOf(PoultryEventOutcomeError)
    expect(failure).toMatchObject({ outcomeUnknown: true })
  })

  it('allows the event form to be corrected after a confirmed database rejection', async () => {
    const fetcher = vi.fn(async () => jsonResponse({
      code: 'P0001',
      message: 'would make the current bird count negative',
    }, 400))
    let failure: unknown
    try {
      await recordPoultryEvent(createTestClient(fetcher), farmId, batchId, 'request-id', {
        eventType: 'death',
        quantityChange: -10,
        eventDate: '2026-11-20',
        reason: null,
      })
    } catch (cause) {
      failure = cause
    }

    expect(failure).toBeInstanceOf(PoultryEventOutcomeError)
    expect(failure).toMatchObject({ outcomeUnknown: false })
  })

  it('surfaces database permission errors rather than treating them as empty data', async () => {
    const fetcher = vi.fn(async () => jsonResponse({
      code: '42501',
      message: 'permission denied for table poultry_batches',
    }, 403))

    await expect(getPoultryBatches(createTestClient(fetcher), farmId))
      .rejects.toThrow('permission denied for table poultry_batches')
  })
})
