import { z } from 'zod'
import { inventoryCategories, inventoryUnits } from './inventoryTypes'
import type { InventoryCategory, InventoryUnit } from './inventoryTypes'

const maximumQuantity = 999_999_999.999

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

const dateInput = (label: string) => z.string()
  .refine(isValidDate, `Enter a valid ${label}.`)

const categoryInput = z.string().refine(
  (value): value is InventoryCategory => inventoryCategories.some((category) => category === value),
  'Choose an item category.',
)

const unitInput = z.string().refine(
  (value): value is InventoryUnit => inventoryUnits.some((unit) => unit === value),
  'Choose a base unit.',
)

const unsignedQuantity = z.string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/, 'Enter a number with no more than three decimal places.')
  .transform(Number)
  .refine(Number.isFinite, 'Enter a valid quantity.')
  .refine((value) => value <= maximumQuantity, 'The quantity exceeds the supported range.')

const positiveQuantity = unsignedQuantity
  .refine((value) => value > 0, 'Enter a quantity greater than zero.')

const signedQuantity = z.string()
  .trim()
  .regex(/^-?(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/, 'Enter a signed number with no more than three decimal places.')
  .transform(Number)
  .refine(Number.isFinite, 'Enter a valid quantity change.')
  .refine((value) => Math.abs(value) <= maximumQuantity, 'The quantity change exceeds the supported range.')
  .refine((value) => value !== 0, 'Enter a non-zero quantity change.')

const optionalReorderLevel = z.string()
  .trim()
  .transform((value) => value || null)
  .pipe(z.union([
    z.null(),
    unsignedQuantity,
  ]))

const optionalText = z.string().trim().transform((value) => value || null)

export const inventoryItemFormSchema = z.object({
  name: z.string()
    .trim()
    .min(1, 'Enter an item name.')
    .max(120, 'Item names must be 120 characters or fewer.'),
  category: categoryInput,
  unit: unitInput,
  reorderLevel: optionalReorderLevel,
})

export type InventoryItemFormValues = z.input<typeof inventoryItemFormSchema>
export type InventoryItemFormData = z.output<typeof inventoryItemFormSchema>

export const inventoryAdjustmentFormSchema = (currentBalance: number) => z.object({
  quantityChange: signedQuantity,
  adjustedOn: dateInput('adjustment date'),
  reason: z.string().trim().min(1, 'Enter a reason for this stock adjustment.'),
}).superRefine((values, context) => {
  const projectedBalance = currentBalance + values.quantityChange
  if (projectedBalance < -0.0005) {
    context.addIssue({
      code: 'custom',
      path: ['quantityChange'],
      message: 'This adjustment cannot reduce stock below zero.',
    })
  }
})

export const inventoryConsumptionFormSchema = (
  currentBalance: number,
  category: InventoryCategory,
) => z.object({
  quantity: positiveQuantity,
  consumedOn: dateInput('consumption date'),
  sourceType: z.enum(['none', 'animal', 'batch']),
  animalId: z.string(),
  batchId: z.string(),
  notes: optionalText,
}).superRefine((values, context) => {
  if (category === 'medicine') {
    context.addIssue({
      code: 'custom',
      path: ['quantity'],
      message: 'Medicine use must be recorded with its treatment or vaccination.',
    })
  }
  if (values.quantity - currentBalance > 0.0005) {
    context.addIssue({
      code: 'custom',
      path: ['quantity'],
      message: 'The quantity exceeds available stock.',
    })
  }
  if (values.animalId && values.batchId) {
    context.addIssue({
      code: 'custom',
      path: ['batchId'],
      message: 'Choose an animal or a poultry batch, not both.',
    })
  }
  if (values.sourceType === 'animal' && !values.animalId) {
    context.addIssue({
      code: 'custom',
      path: ['animalId'],
      message: 'Choose an animal for this linked stock use.',
    })
  }
  if (values.sourceType === 'batch' && !values.batchId) {
    context.addIssue({
      code: 'custom',
      path: ['batchId'],
      message: 'Choose a poultry batch for this linked stock use.',
    })
  }
  if (values.sourceType === 'none' && (values.animalId || values.batchId)) {
    context.addIssue({
      code: 'custom',
      path: ['sourceType'],
      message: 'Select the linked source type or clear the source.',
    })
  }
})

export type InventoryAdjustmentFormValues = z.input<ReturnType<typeof inventoryAdjustmentFormSchema>>
export type InventoryAdjustmentFormData = z.output<ReturnType<typeof inventoryAdjustmentFormSchema>>
export type InventoryConsumptionFormValues = z.input<ReturnType<typeof inventoryConsumptionFormSchema>>
export type InventoryConsumptionFormData = z.output<ReturnType<typeof inventoryConsumptionFormSchema>>

export function inventoryItemInput(values: InventoryItemFormData) {
  return {
    ...values,
    category: values.category as InventoryCategory,
    unit: values.unit as InventoryUnit,
  }
}
