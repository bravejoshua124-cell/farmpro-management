import type { PaymentMethod } from '../../../shared/paymentMethods'

export { paymentMethods } from '../../../shared/paymentMethods'
export type { PaymentMethod } from '../../../shared/paymentMethods'
export type SaleSourceType = 'product' | 'animal' | 'batch'
export type SalePaymentStatus = 'unpaid' | 'partial' | 'settled'
export type SaleSort = 'recent' | 'oldest' | 'total-high' | 'total-low' | 'customer'

export interface SaleLineInput {
  sourceType: SaleSourceType
  sourceId: string
  quantity: string
  unitPrice: string
}

export interface SaleInput {
  customerId: string | null
  soldOn: string
  reference: string | null
  notes: string | null
  lines: SaleLineInput[]
}

export interface SaleLine {
  id: string
  sourceType: SaleSourceType
  sourceId: string
  sourceLabel: string
  unit: string | null
  quantity: string
  unitPrice: string
}

export interface SalePayment {
  id: string
  amount: string
  paidOn: string
  method: PaymentMethod | null
  reference: string | null
}

export interface SaleRecord {
  id: string
  farmId: string
  customerId: string | null
  customerName: string | null
  soldOn: string
  reference: string | null
  notes: string | null
  createdAt: string
  lineCount: number
  totalAmount: string
  paidAmount: string
  balanceAmount: string
  paymentStatus: SalePaymentStatus
}

export interface SaleDetails extends SaleRecord {
  lines: SaleLine[]
  payments: SalePayment[]
}

export interface SaleCustomerOption {
  id: string
  name: string
}

export interface SaleSourceOption {
  id: string
  type: SaleSourceType
  label: string
  unit: string | null
  available: string
}

export interface SalesOptions {
  customers: SaleCustomerOption[]
  products: SaleSourceOption[]
  animals: SaleSourceOption[]
  batches: SaleSourceOption[]
}

export interface PaymentInput {
  amount: string
  paidOn: string
  method: PaymentMethod | ''
  reference: string | null
}

export interface SalesSummary {
  saleCount: number
  totalAmount: string
  paidAmount: string
  balanceAmount: string
}

export interface DemoSalesStore {
  sales: SaleRecord[]
  options: SalesOptions
  saveCustomer: (customer: SaleCustomerOption) => void
  removeCustomer: (customerId: string) => void
  getDetails: (saleId: string) => SaleDetails
  createSale: (input: SaleInput, requestId: string) => Promise<string>
  recordPayment: (saleId: string, input: PaymentInput, requestId: string) => Promise<string>
}
