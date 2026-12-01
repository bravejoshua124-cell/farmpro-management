import { describe, expect, it } from 'vitest'
import { isBrowserSafeSupabaseKey } from './client'

function keyForRole(role: string) {
  return `header.${btoa(JSON.stringify({ role }))}.signature`
}

describe('browser Supabase key safety', () => {
  it('rejects secret and service-role keys', () => {
    expect(isBrowserSafeSupabaseKey('sb_secret_example')).toBe(false)
    expect(isBrowserSafeSupabaseKey(keyForRole('service_role'))).toBe(false)
  })

  it('accepts publishable and anon keys', () => {
    expect(isBrowserSafeSupabaseKey('sb_publishable_example')).toBe(true)
    expect(isBrowserSafeSupabaseKey(keyForRole('anon'))).toBe(true)
  })
})
