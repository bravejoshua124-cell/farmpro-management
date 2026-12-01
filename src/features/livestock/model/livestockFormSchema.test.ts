import { describe, expect, it } from 'vitest'
import { livestockFormSchema } from './livestockFormSchema'

const validAnimal = {
  species: 'goat',
  tagCode: '  KJ-12  ',
  name: '  Malaika  ',
  sex: 'female',
  birthDate: '2024-03-10',
  acquiredOn: '2024-03-11',
  damId: '',
  sireId: '',
}

describe('livestock form validation', () => {
  it('requires a supported species and acquisition date', () => {
    const result = livestockFormSchema.safeParse({
      ...validAnimal,
      species: '',
      acquiredOn: '',
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path[0])).toContain('species')
      expect(result.error.issues.map((issue) => issue.path[0])).toContain('acquiredOn')
    }
  })

  it('trims optional text and normalizes blank optional fields to null', () => {
    const result = livestockFormSchema.parse({
      ...validAnimal,
      name: '  ',
      damId: '',
      sireId: '',
    })

    expect(result.tagCode).toBe('KJ-12')
    expect(result.name).toBeNull()
    expect(result.damId).toBeNull()
    expect(result.sireId).toBeNull()
  })

  it('rejects future acquisition dates and birth dates after acquisition', () => {
    const future = new Date()
    future.setDate(future.getDate() + 1)
    const futureDate = new Date(future.getTime() - future.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10)
    future.setDate(future.getDate() + 1)
    const laterDate = new Date(future.getTime() - future.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10)
    const result = livestockFormSchema.safeParse({
      ...validAnimal,
      acquiredOn: futureDate,
      birthDate: laterDate,
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'acquiredOn')).toBe(true)
      expect(result.error.issues.some((issue) => issue.path[0] === 'birthDate')).toBe(true)
    }
  })

  it('does not accept the same animal as both parents', () => {
    const result = livestockFormSchema.safeParse({
      ...validAnimal,
      damId: 'animal-1',
      sireId: 'animal-1',
    })

    expect(result.success).toBe(false)
  })
})
