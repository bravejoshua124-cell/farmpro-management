import type { PaymentMethod } from '../../../shared/paymentMethods'

export type PurchasePaymentStatus = 'unpaid' | 'partial' | 'settled'
export type PurchaseSort = 'recent' | 'oldest' | 'total-high' | 'total-low' | 'supplier'

export interface PurchaseLineInput {
  itemId: string
  quantity: string
  unitCost: string
}

export interface PurchaseInput {
  supplierId: string | null
  purchasedOn: string
  reference: string | null
  notes: string | null
  lines: PurchaseLineInput[]
}

export interface PurchaseLine {
  id: string
  itemId: string
  itemName: string
  unit: string
  quantity: string
  unitCost: string
}

export interface PurchasePayment {
  id: string
  amount: string
  paidOn: string
  method: PaymentMethod | null
  reference: string | null
}

export interface PurchaseRecord {
  id: string
  farmId: string
  supplierId: string | null
  supplierName: string | null
  purchasedOn: string
  reference: string | null
  notes: string | null
  createdAt: string
  lineCount: number
  totalAmount: string
  paidAmount: string
  balanceAmount: string
  paymentStatus: PurchasePaymentStatus
}

export interface PurchaseDetails extends PurchaseRecord {
  lines: PurchaseLine[]
  payments: PurchasePayment[]
}

export interface PurchaseSupplierOption {
  id: string
  name: string
}

export interface PurchaseItemOption {
  id: string
  name: string
  unit: string
}

export interface PurchasesOptions {
  suppliers: PurchaseSupplierOption[]
  items: PurchaseItemOption[]
}

export interface PurchasePaymentInput {
  amount: string
  paidOn: string
  method: PaymentMethod | ''
  reference: string | null
}

export interface PurchasesSummary {
  purchaseCount: number
  totalAmount: string
  paidAmount: string
  balanceAmount: string
}

export interface DemoPurchasesStore {
  purchases: PurchaseRecord[]
  options: PurchasesOptions
  getDetails: (purchaseId: string) => PurchaseDetails
  saveSupplier: (supplier: PurchaseSupplierOption) => void
  removeSupplier: (supplierId: string) => void
  createPurchase: (input: PurchaseInput, requestId: string) => Promise<string>
  recordPayment: (
    purchaseId: string,
    input: PurchasePaymentInput,
    requestId: string,
  ) => Promise<string>
}
