export const paymentMethods = ['cash', 'bank_transfer', 'mobile_money', 'card', 'other'] as const
export type PaymentMethod = typeof paymentMethods[number]
