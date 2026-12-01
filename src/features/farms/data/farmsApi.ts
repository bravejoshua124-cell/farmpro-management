import type { SupabaseClient } from '@supabase/supabase-js'
import type { FarmEditableFields } from '../model/farmTypes'

export interface FarmSummary {
  id: string
  name: string
  currencyCode: string
  timezone: string
}

interface FarmRow {
  id: string
  name: string
  currency_code: string
  timezone: string
}

function isFarmRow(value: unknown): value is FarmRow {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return typeof row.id === 'string'
    && typeof row.name === 'string'
    && typeof row.currency_code === 'string'
    && typeof row.timezone === 'string'
}

export async function getFarm(client: SupabaseClient): Promise<FarmSummary | null> {
  const { data, error } = await client
    .from('farms')
    .select('id, name, currency_code, timezone')
    .maybeSingle()

  if (error) throw error
  if (data === null) return null
  if (!isFarmRow(data)) {
    throw new Error('The farm response did not match the expected format.')
  }
  return mapFarmRow(data)
}

export async function createFarm(
  client: SupabaseClient,
  input: FarmEditableFields,
): Promise<FarmSummary> {
  const { data, error } = await client
    .from('farms')
    .insert({ name: input.name, currency_code: input.currencyCode, timezone: input.timezone })
    .select('id, name, currency_code, timezone')
    .single()

  if (error) throw error
  if (!isFarmRow(data)) throw new Error('The new farm response did not match the expected format.')
  return mapFarmRow(data)
}

export async function updateFarm(
  client: SupabaseClient,
  farmId: string,
  input: FarmEditableFields,
): Promise<FarmSummary> {
  const { data, error } = await client
    .from('farms')
    .update({ name: input.name, currency_code: input.currencyCode, timezone: input.timezone })
    .eq('id', farmId)
    .select('id, name, currency_code, timezone')
    .single()

  if (error) throw error
  if (!isFarmRow(data)) throw new Error('The updated farm response did not match the expected format.')
  return mapFarmRow(data)
}

function mapFarmRow(row: FarmRow): FarmSummary {
  return {
    id: row.id,
    name: row.name,
    currencyCode: row.currency_code,
    timezone: row.timezone,
  }
}
