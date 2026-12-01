import { z } from 'zod'
import { localDateToday } from '../../livestock/livestockUtils'
import {
  poultryEventTypes,
  poultryPurposes,
  poultrySpecies,
  type PoultryPurpose,
  type PoultrySpecies,
} from './poultryTypes'

const maximumInteger = 2_147_483_647
const optionalText = z.string().trim().transform((value) => value || null)

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

const dateInput = (label: string) => z.string()
  .refine(isValidDate, `Enter a valid ${label}.`)

const speciesInput = z.string().refine(
  (value): value is PoultrySpecies => poultrySpecies.some((species) => species === value),
  'Choose a poultry type.',
)
const purposeInput = z.string().refine(
  (value): value is PoultryPurpose => poultryPurposes.some((purpose) => purpose === value),
  'Choose a batch purpose.',
)

const positiveIntegerInput = z.string()
  .regex(/^[1-9]\d*$/, 'Enter a whole number greater than zero.')
  .transform(Number)
  .refine(Number.isSafeInteger, 'Enter a whole number within the supported range.')
  .refine((value) => value <= maximumInteger, 'The count exceeds the supported range.')

export const poultryBatchFormSchema = z.object({
  species: speciesInput,
  purpose: purposeInput,
  batchName: optionalText,
  acquiredOn: dateInput('acquisition date'),
  initialCount: positiveIntegerInput,
}).superRefine((values, context) => {
  if (values.acquiredOn > localDateToday()) {
    context.addIssue({
      code: 'custom',
      path: ['acquiredOn'],
      message: 'The acquisition date cannot be in the future.',
    })
  }
})

const poultryEventBaseSchema = z.object({
  eventType: z.enum(poultryEventTypes, { error: 'Choose an event type.' }),
  quantity: positiveIntegerInput,
  direction: z.enum(['increase', 'decrease']),
  eventDate: dateInput('event date'),
  reason: z.string().trim(),
})

export function createPoultryEventSchema(currentCount: number) {
  return poultryEventBaseSchema.superRefine((values, context) => {
    if (values.eventType === 'adjustment' && !values.reason) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Enter a reason for this count adjustment.',
      })
    }

    const quantityChange = values.eventType === 'death' || (
      values.eventType === 'adjustment' && values.direction === 'decrease'
    ) ? -values.quantity : values.quantity

    if (currentCount + quantityChange < 0) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'The change cannot reduce the current bird count below zero.',
      })
    } else if (currentCount + quantityChange > maximumInteger) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'The change cannot exceed the supported bird-count range.',
      })
    }
  })
}

export type PoultryBatchFormValues = z.input<typeof poultryBatchFormSchema>
export type PoultryBatchFormData = z.output<typeof poultryBatchFormSchema>
export type PoultryEventFormValues = z.input<ReturnType<typeof createPoultryEventSchema>>
export type PoultryEventFormData = z.output<ReturnType<typeof createPoultryEventSchema>>
