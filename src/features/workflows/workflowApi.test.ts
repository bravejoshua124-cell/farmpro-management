import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  createBreedingEvent,
  createTask,
  getWorkflowData,
  recordExpense,
  recordExpensePayment,
  recordHealthEvent,
  recordProduction,
} from './workflowApi'

const farmId = 'c8a9c1ac-cddb-42e5-a3f1-a9f62aa83d19'
let clientNumber = 0

function createTestClient(fetcher: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'test-publishable-key', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
      storageKey: `workflow-test-${clientNumber++}`,
    },
    global: { fetch: fetcher },
  })
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('workflow API', () => {
  it('uses the established atomic RPCs for production, health, expenses, and payments', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      calls.push({ url: String(request), body })
      return jsonResponse('record-id')
    })
    const client = createTestClient(fetcher)

    await recordProduction(client, farmId, 'production-request', {
      itemId: 'product-id',
      quantity: '2.5',
      recordedOn: '2026-11-27',
      animalId: null,
      batchId: 'batch-id',
      notes: null,
    })
    await recordHealthEvent(client, farmId, 'health-request', {
      animalId: null,
      batchId: 'batch-id',
      eventType: 'treatment',
      recordedOn: '2026-11-27',
      description: 'Treat flock',
      medicineItemId: 'medicine-id',
      quantity: '0.5',
      notes: null,
    })
    await recordExpense(client, farmId, 'expense-request', {
      supplierId: null,
      category: 'labor',
      amount: '1000',
      spentOn: '2026-11-27',
      description: 'Seasonal work',
    })
    await recordExpensePayment(client, farmId, 'expense-id', 'payment-request', {
      amount: '500',
      paidOn: '2026-11-28',
      method: 'cash',
      reference: 'RC-1',
    })

    expect(calls.map((call) => new URL(call.url).pathname.split('/').pop())).toEqual([
      'record_production',
      'record_health_event',
      'record_expense',
      'record_payment',
    ])
    expect(calls[0]?.body).toMatchObject({
      p_farm_id: farmId,
      p_request_id: 'production-request',
      p_item_id: 'product-id',
      p_animal_id: null,
      p_batch_id: 'batch-id',
      p_quantity: '2.5',
    })
    expect(calls[1]?.body).toMatchObject({
      p_request_id: 'health-request',
      p_event_type: 'treatment',
      p_medicine_item_id: 'medicine-id',
      p_quantity: '0.5',
    })
    expect(calls[2]?.body).toMatchObject({
      p_request_id: 'expense-request',
      p_amount: '1000',
      p_spent_on: '2026-11-27',
    })
    expect(calls[3]?.body).toMatchObject({
      p_request_id: 'payment-request',
      p_sale_id: null,
      p_purchase_id: null,
      p_expense_id: 'expense-id',
      p_amount: '500',
      p_method: 'cash',
    })
    expect(calls.every((call) => new URL(call.url).pathname.includes('/rpc/'))).toBe(true)
  })

  it('uses farm-scoped reads and only schema-permitted direct writes for breeding and tasks', async () => {
    const calls: { url: string; method: string; body: Record<string, unknown> | null }[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = String(request)
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null,
      })
      if ((init?.method ?? 'GET') === 'GET' && url.includes('/tasks?')) return jsonResponse([{
        id: 'task-id',
        farm_id: farmId,
        title: 'Review feed',
        description: null,
        due_on: null,
        status: 'open',
        completed_at: null,
        created_at: '2026-11-27T10:00:00Z',
      }])
      return jsonResponse({ id: 'inserted-id' })
    })
    const client = createTestClient(fetcher)

    const data = await getWorkflowData(client, farmId, 'tasks')
    expect(data.tasks).toMatchObject([{ id: 'task-id', farmId, title: 'Review feed', status: 'open' }])
    await createTask(client, farmId, { title: 'Inspect waterers', description: null, dueOn: null })
    await createBreedingEvent(client, farmId, {
      damId: 'dam-id',
      sireId: null,
      eventType: 'mating',
      eventDate: '2026-11-27',
      result: '',
      expectedDueDate: null,
      notes: null,
    })

    expect(new URL(calls[0]!.url).searchParams.get('farm_id')).toBe(`eq.${farmId}`)
    expect(calls.slice(1).map((call) => call.url)).toEqual(expect.arrayContaining([
      expect.stringContaining('/rest/v1/tasks'),
      expect.stringContaining('/rest/v1/breeding_events'),
    ]))
    expect(calls.slice(1).every((call) => call.method === 'POST')).toBe(true)
    expect(calls[1]?.body).toMatchObject({
      farm_id: farmId,
      title: 'Inspect waterers',
      status: 'open',
      due_on: null,
    })
    expect(calls[2]?.body).toMatchObject({
      farm_id: farmId,
      dam_id: 'dam-id',
      event_type: 'mating',
      result: null,
    })
  })

  it('uses a stable unique tie-breaker when paginating rows with matching dates', async () => {
    const requests: URL[] = []
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const requestUrl = request instanceof Request ? request.url : String(request)
      const url = new URL(requestUrl)
      requests.push(url)
      const firstId = requests.length === 1 ? 0 : 500
      const lastId = requests.length === 1 ? 499 : 500
      const rows = Array.from({ length: lastId - firstId + 1 }, (_, index) => {
        const id = firstId + index
        return {
          id: `task-${String(id).padStart(3, '0')}`,
          farm_id: farmId,
          title: `Task ${id}`,
          description: null,
          due_on: null,
          status: 'open',
          completed_at: null,
          created_at: '2026-11-27T10:00:00Z',
        }
      })
      return jsonResponse(rows, 206)
    })
    const client = createTestClient(fetcher)

    const data = await getWorkflowData(client, farmId, 'tasks')

    expect(data.tasks).toHaveLength(501)
    expect(data.tasks[0]?.id).toBe('task-000')
    expect(data.tasks[500]?.id).toBe('task-500')
    expect(requests).toHaveLength(2)
    expect(requests.every((url) => url.searchParams.get('order') === 'created_at.asc,id.asc')).toBe(true)
  })
})
