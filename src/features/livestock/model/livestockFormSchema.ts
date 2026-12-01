import { z } from 'zod'
import { livestockSpecies, type LivestockSpecies } from './livestockTypes'

const optionalText = z.string().trim().transform((value) => value || null)
const speciesSchema = z.string()
  .refine(
    (value): value is LivestockSpecies => livestockSpecies.some((species) => species === value),
    'Choose a species.',
  )

export const livestockFormSchema = z.object({
  species: speciesSchema,
  tagCode: optionalText,
  name: optionalText,
  sex: z.enum(['female', 'male', 'unknown', '']).transform((value) => value || null),
  birthDate: z.string().transform((value) => value || null),
  acquiredOn: z.string().min(1, 'Enter the acquisition date.'),
  damId: z.string().transform((value) => value || null),
  sireId: z.string().transform((value) => value || null),
}).superRefine((values, context) => {
  const today = new Date()
  const todayDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10)

  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.acquiredOn)) {
    context.addIssue({
      code: 'custom',
      path: ['acquiredOn'],
      message: 'Enter a valid acquisition date.',
    })
  } else if (values.acquiredOn > todayDate) {
    context.addIssue({
      code: 'custom',
      path: ['acquiredOn'],
      message: 'The acquisition date cannot be in the future.',
    })
  }

  if (values.birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.birthDate)) {
      context.addIssue({
        code: 'custom',
        path: ['birthDate'],
        message: 'Enter a valid birth date.',
      })
    } else if (values.birthDate > values.acquiredOn) {
      context.addIssue({
        code: 'custom',
        path: ['birthDate'],
        message: 'Birth date cannot be after the acquisition date.',
      })
    }
  }

  if (values.damId && values.damId === values.sireId) {
    context.addIssue({
      code: 'custom',
      path: ['sireId'],
      message: 'Choose a different animal for the sire.',
    })
  }
})

export type LivestockFormValues = z.input<typeof livestockFormSchema>
export type LivestockFormData = z.output<typeof livestockFormSchema>
