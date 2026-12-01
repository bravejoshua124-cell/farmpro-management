import { z } from 'zod'
import { paymentMethods } from '../../../shared/paymentMethods'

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

function wholeAmountFitsDatabase(value: string, allowZero: boolean) {
  if (!/^\d{1,18}$/.test(value)) return false
  const amount = BigInt(value)
  return amount <= maximumWholeAmount && (allowZero || amount > 0n)
}

export const purchaseLineSchema = z.object({
  itemId: z.string().trim().min(1, 'Choose an inventory item.'),
  quantity: z.string()
    .trim()
    .refine(quantityFitsDatabase, 'Enter a positive quantity with up to three decimal places.'),
  unitCost: z.string()
    .trim()
    .refine((value) => wholeAmountFitsDatabase(value, true), 'Enter a non-negative whole-unit cost.'),
})

export const purchaseFormSchema = z.object({
  supplierId: z.string(),
  purchasedOn: z.string().refine(isValidDate, 'Enter a valid purchase date.'),
  reference: z.string().trim(),
  notes: z.string().trim(),
  lines: z.array(purchaseLineSchema).min(1, 'Add at least one purchase line.'),
})

export const purchasePaymentFormSchema = z.object({
  amount: z.string()
    .trim()
    .refine((value) => wholeAmountFitsDatabase(value, false), 'Enter a positive whole-unit payment amount.'),
  paidOn: z.string().refine(isValidDate, 'Enter a valid payment date.'),
  method: z.union([z.literal(''), z.enum(paymentMethods)]),
  reference: z.string().trim(),
})

export type PurchaseFormValues = z.input<typeof purchaseFormSchema>
export type PurchaseFormData = z.output<typeof purchaseFormSchema>
export type PurchasePaymentFormValues = z.input<typeof purchasePaymentFormSchema>
export type PurchasePaymentFormData = z.output<typeof purchasePaymentFormSchema>

export function getPurchaseInput(values: PurchaseFormData) {
  return {
    supplierId: values.supplierId || null,
    purchasedOn: values.purchasedOn,
    reference: values.reference || null,
    notes: values.notes || null,
    lines: values.lines,
  }
}

export function getPurchasePaymentInput(values: PurchasePaymentFormData) {
  return {
    amount: values.amount,
    paidOn: values.paidOn,
    method: values.method,
    reference: values.reference || null,
  }
}
