import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { getAnimals } from './livestockApi'

const farmId = '971c5a1d-7c14-4ae3-9c3b-76fd744de087'

function createTestClient(fetcher: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'test-publishable-key', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: { fetch: fetcher },
  })
}

describe('livestock API', () => {
  it('scopes list queries to the account farm and returns an honest empty result', async () => {
    let requestUrl = ''
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      requestUrl = String(request)
      return new Response('[]', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    await expect(getAnimals(createTestClient(fetcher), farmId)).resolves.toEqual([])
    expect(requestUrl).toContain(`farm_id=eq.${farmId}`)
    expect(requestUrl).toContain('animals')
  })

  it('loads records and calculated statuses across API page boundaries', async () => {
    let animalPage = 0
    let statusPage = 0
    const records = Array.from({ length: 501 }, (_, index) => ({
      id: `animal-${index}`,
      farm_id: farmId,
      species: 'goat',
      tag_code: null,
      name: `Animal ${index}`,
      sex: null,
      birth_date: null,
      acquired_on: '2026-01-01',
      dam_id: null,
      sire_id: null,
      created_at: '2026-01-01T10:00:00.000Z',
      updated_at: '2026-01-01T10:00:00.000Z',
    }))
    const fetcher = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request)
      if (url.includes('/animals?')) {
        const page = animalPage++
        return new Response(JSON.stringify(page === 0 ? records.slice(0, 500) : records.slice(500)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      const page = statusPage++
      const statuses = records.map((record) => ({ animal_id: record.id, status: 'active' }))
      return new Response(JSON.stringify(page === 0 ? statuses.slice(0, 500) : statuses.slice(500)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    const animals = await getAnimals(createTestClient(fetcher), farmId)
    expect(animals).toHaveLength(501)
    expect(animals[500].status).toBe('active')
    expect(animalPage).toBe(2)
    expect(statusPage).toBe(2)
  })

  it('surfaces permission failures rather than presenting an empty list', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      code: '42501',
      message: 'permission denied for table animals',
    }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    }))

    await expect(getAnimals(createTestClient(fetcher), farmId))
      .rejects.toThrow('permission denied for table animals')
  })
})
