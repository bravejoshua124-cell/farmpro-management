import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabaseConfigurationMessage =
  'Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY with a publishable or anon key. Never use a service-role key in the browser.'

function isValidSupabaseUrl(value: string | undefined): value is string {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  } catch {
    return false
  }
}

export function isBrowserSafeSupabaseKey(value: string): boolean {
  if (value.toLowerCase().startsWith('sb_secret_')) return false

  const payload = value.split('.')[1]
  if (!payload) return true

  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const claims: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')))
    return typeof claims !== 'object'
      || claims === null
      || !('role' in claims)
      || claims.role !== 'service_role'
  } catch {
    return true
  }
}

function createConfiguredClient(): SupabaseClient | null {
  if (
    !isValidSupabaseUrl(supabaseUrl)
    || !publishableKey
    || !isBrowserSafeSupabaseKey(publishableKey)
  ) return null

  // A service-role key must never be used by the browser client.
  return createClient(supabaseUrl, publishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  })
}

export const supabaseClient = createConfiguredClient()
