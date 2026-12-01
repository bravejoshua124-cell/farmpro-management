import { demoFarmId } from '../../farms/demo/farmDemoData'
import { calculatePurchaseTotal, getPurchasePaymentStatus } from '../purchaseUtils'
import type {
  PurchaseDetails,
  PurchasePayment,
  PurchaseRecord,
  PurchaseSupplierOption,
} from '../model/purchaseTypes'

const createdAt = '2026-11-24T10:00:00.000Z'

export const demoPurchaseSuppliers: PurchaseSupplierOption[] = [
  { id: 'demo-supplier-kijani', name: 'Kijani Farm Supplies' },
  { id: 'demo-supplier-mwamba', name: 'Mwamba Agricultural Traders' },
  { id: 'demo-supplier-riverbend', name: 'Riverbend General Store' },
]

function createPurchase(
  input: Omit<PurchaseDetails, 'farmId' | 'totalAmount' | 'paidAmount' | 'balanceAmount' | 'paymentStatus'>,
): PurchaseDetails {
  const totalAmount = calculatePurchaseTotal(input.lines.map((line) => ({
    quantity: line.quantity,
    unitCost: line.unitCost,
  })))
  const paidAmount = input.payments.reduce(
    (total, payment) => total + BigInt(payment.amount),
    0n,
  )
  const balanceAmount = totalAmount > paidAmount ? totalAmount - paidAmount : 0n
  const record: PurchaseRecord = {
    ...input,
    farmId: demoFarmId,
    totalAmount: totalAmount.toString(),
    paidAmount: paidAmount.toString(),
    balanceAmount: balanceAmount.toString(),
    paymentStatus: getPurchasePaymentStatus(totalAmount, paidAmount, balanceAmount),
  }
  return { ...record, lines: input.lines, payments: input.payments }
}

function payment(
  id: string,
  amount: string,
  paidOn: string,
  method: PurchasePayment['method'],
  reference: string | null,
): PurchasePayment {
  return { id, amount, paidOn, method, reference }
}

export const demoPurchases: PurchaseDetails[] = [
  createPurchase({
    id: 'demo-purchase-gr-041',
    supplierId: 'demo-supplier-kijani',
    supplierName: 'Kijani Farm Supplies',
    purchasedOn: '2026-11-18',
    reference: 'GR-041',
    notes: 'Monthly layer feed delivery.',
    createdAt,
    lineCount: 1,
    lines: [{
      id: 'demo-purchase-gr-041-line-1',
      itemId: 'demo-inventory-feed',
      itemName: 'Layer feed',
      unit: 'kg',
      quantity: '120',
      unitCost: '2000',
    }],
    payments: [payment('demo-purchase-gr-041-payment-1', '150000', '2026-11-20', 'bank_transfer', 'TRX-041')],
  }),
  createPurchase({
    id: 'demo-purchase-gr-036',
    supplierId: 'demo-supplier-mwamba',
    supplierName: 'Mwamba Agricultural Traders',
    purchasedOn: '2026-11-12',
    reference: 'GR-036',
    notes: null,
    createdAt,
    lineCount: 1,
    lines: [{
      id: 'demo-purchase-gr-036-line-1',
      itemId: 'demo-inventory-medicine',
      itemName: 'Vitamin supplement',
      unit: 'l',
      quantity: '14',
      unitCost: '30000',
    }],
    payments: [payment('demo-purchase-gr-036-payment-1', '420000', '2026-11-12', 'mobile_money', 'MM-036')],
  }),
  createPurchase({
    id: 'demo-purchase-gr-044',
    supplierId: null,
    supplierName: null,
    purchasedOn: '2026-11-09',
    reference: 'GR-044',
    notes: null,
    createdAt,
    lineCount: 1,
    lines: [{
      id: 'demo-purchase-gr-044-line-1',
      itemId: 'demo-inventory-product',
      itemName: 'Egg trays',
      unit: 'tray',
      quantity: '12',
      unitCost: '1500',
    }],
    payments: [],
  }),
  createPurchase({
    id: 'demo-purchase-gr-032',
    supplierId: 'demo-supplier-riverbend',
    supplierName: 'Riverbend General Store',
    purchasedOn: '2026-11-04',
    reference: 'GR-032',
    notes: 'Water nipples for the layer house.',
    createdAt,
    lineCount: 1,
    lines: [{
      id: 'demo-purchase-gr-032-line-1',
      itemId: 'demo-inventory-supplies',
      itemName: 'Water nipples',
      unit: 'unit',
      quantity: '20',
      unitCost: '1000',
    }],
    payments: [payment('demo-purchase-gr-032-payment-1', '10000', '2026-11-05', 'cash', null)],
  }),
  createPurchase({
    id: 'demo-purchase-gr-021',
    supplierId: 'demo-supplier-kijani',
    supplierName: 'Kijani Farm Supplies',
    purchasedOn: '2026-10-25',
    reference: 'GR-021',
    notes: 'Historical receipt for a retired item.',
    createdAt,
    lineCount: 1,
    lines: [{
      id: 'demo-purchase-gr-021-line-1',
      itemId: 'demo-inventory-retired',
      itemName: 'Old mineral blend',
      unit: 'kg',
      quantity: '5',
      unitCost: '5000',
    }],
    payments: [],
  }),
]
