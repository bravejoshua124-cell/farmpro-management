import { z } from 'zod'
import { paymentMethods } from '../../shared/paymentMethods'

export const expenseCategories = ['labor', 'utilities', 'veterinary', 'transport', 'maintenance', 'other'] as const
const maximumQuantityMilli = 999_999_999_999n
const maximumWholeAmount = 999_999_999_999_999_999n

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function positiveQuantity(value: string) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(value)) return false
  const [whole, fraction = ''] = value.split('.')
  const milli = BigInt(whole) * 1000n + BigInt((fraction + '000').slice(0, 3))
  return milli > 0n && milli <= maximumQuantityMilli
}

function wholeAmount(value: string) {
  return /^\d{1,18}$/.test(value) && BigInt(value) > 0n && BigInt(value) <= maximumWholeAmount
}

const dateSchema = z.string().refine(isValidDate, 'Enter a valid date.')
const quantitySchema = z.string().trim().refine(positiveQuantity, 'Enter a positive quantity with up to three decimal places.')

export const productionSchema = z.object({
  itemId: z.string().trim().min(1, 'Choose a product item.'),
  quantity: quantitySchema,
  recordedOn: dateSchema,
  animalId: z.string(),
  batchId: z.string(),
  notes: z.string().trim(),
}).superRefine((data, context) => {
  if (Boolean(data.animalId) === Boolean(data.batchId)) {
    context.addIssue({ code: 'custom', path: ['animalId'], message: 'Choose exactly one animal or poultry batch.' })
  }
})

export const healthEventSchema = z.object({
  animalId: z.string(),
  batchId: z.string(),
  eventType: z.enum(['checkup', 'illness', 'treatment', 'vaccination', 'death']),
  recordedOn: dateSchema,
  description: z.string().trim().min(1, 'Describe the health event.').max(2000),
  medicineItemId: z.string(),
  quantity: z.string().trim(),
  notes: z.string().trim(),
}).superRefine((data, context) => {
  if (Boolean(data.animalId) === Boolean(data.batchId)) {
    context.addIssue({ code: 'custom', path: ['animalId'], message: 'Choose exactly one animal or poultry batch.' })
  }
  if (data.eventType === 'death' && !data.animalId) {
    context.addIssue({ code: 'custom', path: ['animalId'], message: 'Death records can only be recorded for an animal.' })
  }
  if ((data.medicineItemId === '') !== (data.quantity === '')) {
    context.addIssue({ code: 'custom', path: ['quantity'], message: 'Choose a medicine and enter its administered quantity together.' })
  }
  if (data.quantity && !positiveQuantity(data.quantity)) {
    context.addIssue({ code: 'custom', path: ['quantity'], message: 'Enter a positive quantity with up to three decimal places.' })
  }
  if (data.medicineItemId && !['treatment', 'vaccination'].includes(data.eventType)) {
    context.addIssue({ code: 'custom', path: ['medicineItemId'], message: 'Medicine can only be recorded for treatment or vaccination.' })
  }
})

export const breedingEventSchema = z.object({
  damId: z.string().trim().min(1, 'Choose a dam.'),
  sireId: z.string(),
  eventType: z.enum(['mating', 'pregnancy_check', 'birth']),
  eventDate: dateSchema,
  result: z.union([z.literal(''), z.enum(['pregnant', 'not_pregnant', 'unknown'])]),
  expectedDueDate: z.union([z.literal(''), dateSchema]),
  notes: z.string().trim(),
}).superRefine((data, context) => {
  if (data.sireId && data.damId === data.sireId) {
    context.addIssue({ code: 'custom', path: ['sireId'], message: 'Dam and sire must be different animals.' })
  }
  if (data.eventType === 'pregnancy_check' && !data.result) {
    context.addIssue({ code: 'custom', path: ['result'], message: 'Choose the pregnancy-check result.' })
  }
  if (data.expectedDueDate && data.expectedDueDate < data.eventDate) {
    context.addIssue({ code: 'custom', path: ['expectedDueDate'], message: 'The expected due date cannot be before the event date.' })
  }
})

export const taskSchema = z.object({
  title: z.string().trim().min(1, 'Enter a task title.').max(160, 'Use 160 characters or fewer.'),
  description: z.string().trim(),
  dueOn: z.union([z.literal(''), dateSchema]),
})

export const counterpartySchema = z.object({
  role: z.enum(['customer', 'supplier', 'both']),
  name: z.string().trim().min(1, 'Enter a contact name.').max(160),
  phone: z.string().trim(),
  email: z.string().trim().refine((value) => !value || z.email().safeParse(value).success, 'Enter a valid email address.'),
  address: z.string().trim(),
})

export const expenseSchema = z.object({
  supplierId: z.string(),
  category: z.enum(expenseCategories),
  amount: z.string().trim().refine(wholeAmount, 'Enter a positive whole-unit amount.'),
  spentOn: dateSchema,
  description: z.string().trim().min(1, 'Enter an expense description.').max(2000),
})

export const expensePaymentSchema = z.object({
  amount: z.string().trim().refine(wholeAmount, 'Enter a positive whole-unit payment amount.'),
  paidOn: dateSchema,
  method: z.union([z.literal(''), z.enum(paymentMethods)]),
  reference: z.string().trim(),
})

export type ProductionForm = z.input<typeof productionSchema>
export type HealthEventForm = z.input<typeof healthEventSchema>
export type BreedingEventForm = z.input<typeof breedingEventSchema>
export type TaskForm = z.input<typeof taskSchema>
export type CounterpartyForm = z.input<typeof counterpartySchema>
export type ExpenseForm = z.input<typeof expenseSchema>
export type ExpensePaymentForm = z.input<typeof expensePaymentSchema>
