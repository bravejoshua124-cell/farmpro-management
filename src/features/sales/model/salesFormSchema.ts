import { z } from 'zod'
import { paymentMethods } from './salesTypes'

const maximumQuantityMilli = 999_999_999_999n
const maximumWholeAmount = 999_999_999_999_999_999n

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function quantityFitsDatabase(value: string) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(value)) return false
  const [whole, fraction = ''] = value.split('.')
  const milli = BigInt(whole) * 1000n + BigInt((fraction + '000').slice(0, 3))
  return milli > 0n && milli <= maximumQuantityMilli
}

function isWholeAmount(value: string, allowZero: boolean) {
  if (!/^\d{1,18}$/.test(value)) return false
  const amount = BigInt(value)
  return amount <= maximumWholeAmount && (allowZero || amount > 0n)
}

export const saleLineSchema = z.object({
  sourceType: z.enum(['product', 'animal', 'batch']),
  sourceId: z.string().trim().min(1, 'Choose a product, animal, or poultry batch.'),
  quantity: z.string()
    .trim()
    .refine(quantityFitsDatabase, 'Enter a positive quantity with up to three decimal places.'),
  unitPrice: z.string()
    .trim()
    .refine((value) => isWholeAmount(value, true), 'Enter a whole-unit price from 0 to 999,999,999,999,999,999.'),
})

export const saleFormSchema = z.object({
  customerId: z.string(),
  soldOn: z.string().refine(isValidDate, 'Enter a valid sale date.'),
  reference: z.string().trim(),
  notes: z.string().trim(),
  lines: z.array(saleLineSchema).min(1, 'Add at least one sale line.'),
}).superRefine((sale, context) => {
  sale.lines.forEach((line, index) => {
    if (line.sourceType === 'animal' && line.quantity !== '1') {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lines', index, 'quantity'],
        message: 'An individual animal sale must have a quantity of 1.',
      })
    }
    if (line.sourceType === 'batch' && !/^\d+$/.test(line.quantity)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lines', index, 'quantity'],
        message: 'Poultry batch quantities must be whole numbers.',
      })
    }
  })
})

export const paymentFormSchema = z.object({
  amount: z.string()
    .trim()
    .refine((value) => isWholeAmount(value, false), 'Enter a positive whole-unit payment amount.'),
  paidOn: z.string().refine(isValidDate, 'Enter a valid payment date.'),
  method: z.union([z.literal(''), z.enum(paymentMethods)]),
  reference: z.string().trim(),
})

export type SaleFormValues = z.input<typeof saleFormSchema>
export type SaleFormData = z.output<typeof saleFormSchema>
export type PaymentFormValues = z.input<typeof paymentFormSchema>
export type PaymentFormData = z.output<typeof paymentFormSchema>

export function getSaleInput(values: SaleFormData) {
  return {
    customerId: values.customerId || null,
    soldOn: values.soldOn,
    reference: values.reference || null,
    notes: values.notes || null,
    lines: values.lines,
  }
}

export function getPaymentInput(values: PaymentFormData) {
  return {
    amount: values.amount,
    paidOn: values.paidOn,
    method: values.method,
    reference: values.reference || null,
  }
}
