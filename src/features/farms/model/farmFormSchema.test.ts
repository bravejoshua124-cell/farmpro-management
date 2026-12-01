import { describe, expect, it } from 'vitest'
import { createFarmFormSchema } from './farmFormSchema'

describe('farm form validation', () => {
  const schema = createFarmFormSchema()

  it('accepts setup values and trims the farm name and timezone', () => {
    const result = schema.parse({
      name: '  Kijani Farm  ',
      currencyCode: 'UGX',
      timezone: '  Africa/Kampala  ',
    })

    expect(result).toEqual({
      name: 'Kijani Farm',
      currencyCode: 'UGX',
      timezone: 'Africa/Kampala',
    })
  })

  it('leaves timezone recognition to the database', () => {
    expect(schema.safeParse({
      name: 'Kijani Farm',
      currencyCode: 'UGX',
      timezone: 'PostgreSQL-Only-Timezone',
    }).success).toBe(true)
  })

  it('rejects missing name, currency, and timezone values', () => {
    const result = schema.safeParse({
      name: ' ',
      currencyCode: '',
      timezone: ' ',
    })

    expect(result.success).toBe(false)
  })
})
