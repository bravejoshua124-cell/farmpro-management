import type {
  PurchaseLineInput,
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseSort,
  PurchasesSummary,
} from './model/purchaseTypes'

const maximumWholeAmount = 999_999_999_999_999_999n

export function toWholePurchaseAmount(value: number | string | bigint) {
  const text = String(value).trim()
  if (!/^\d+(?:\.0+)?$/.test(text)) {
    throw new Error('A purchase money value was not a whole currency amount.')
  }
  return BigInt(text.split('.')[0])
}

export function purchaseQuantityToMilli(value: number | string) {
  const text = String(value).trim()
  if (!/^\d+(?:\.\d{1,3})?$/.test(text)) {
    throw new Error('A purchase quantity did not match the supported precision.')
  }
  const [whole, fraction = ''] = text.split('.')
  const milli = BigInt(whole) * 1000n + BigInt((fraction + '000').slice(0, 3))
  if (milli <= 0n || milli > 999_999_999_999n) {
    throw new Error('A purchase quantity was outside the supported range.')
  }
  return milli
}

export function calculatePurchaseLineTotal(quantity: number | string, unitCost: number | string) {
  const quantityMilli = purchaseQuantityToMilli(quantity)
  const cost = toWholePurchaseAmount(unitCost)
  return (quantityMilli * cost + 500n) / 1000n
}

export function calculatePurchaseTotal(lines: Pick<PurchaseLineInput, 'quantity' | 'unitCost'>[]) {
  return lines.reduce(
    (total, line) => total + calculatePurchaseLineTotal(line.quantity, line.unitCost),
    0n,
  )
}

export function isPurchaseTotalWithinDatabaseLimit(value: bigint) {
  return value >= 0n && value <= maximumWholeAmount
}

export function formatPurchaseMoney(value: number | string | bigint, currencyCode: string) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(toWholePurchaseAmount(value))
}

export function formatPurchaseQuantity(value: number | string) {
  const milli = purchaseQuantityToMilli(value)
  const whole = milli / 1000n
  const fraction = String(milli % 1000n).padStart(3, '0').replace(/0+$/, '')
  const formattedWhole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(whole)
  return fraction ? `${formattedWhole}.${fraction}` : formattedWhole
}

export function formatPurchaseDate(value: string) {
  const date = new Date(`${value}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

export function getPurchasePaymentStatus(
  totalAmount: number | string | bigint,
  paidAmount: number | string | bigint,
  balanceAmount: number | string | bigint,
): PurchasePaymentStatus {
  const total = toWholePurchaseAmount(totalAmount)
  const paid = toWholePurchaseAmount(paidAmount)
  const balance = toWholePurchaseAmount(balanceAmount)
  if (balance <= 0n && (total === 0n || paid >= total)) return 'settled'
  return paid > 0n ? 'partial' : 'unpaid'
}

export function summarizePurchases(purchases: PurchaseRecord[]): PurchasesSummary {
  const amounts = purchases.reduce((summary, purchase) => ({
    totalAmount: summary.totalAmount + toWholePurchaseAmount(purchase.totalAmount),
    paidAmount: summary.paidAmount + toWholePurchaseAmount(purchase.paidAmount),
    balanceAmount: summary.balanceAmount + toWholePurchaseAmount(purchase.balanceAmount),
  }), {
    totalAmount: 0n,
    paidAmount: 0n,
    balanceAmount: 0n,
  })
  return {
    purchaseCount: purchases.length,
    totalAmount: amounts.totalAmount.toString(),
    paidAmount: amounts.paidAmount.toString(),
    balanceAmount: amounts.balanceAmount.toString(),
  }
}

export function filterPurchases(
  purchases: PurchaseRecord[],
  filters: {
    search: string
    supplierId: string
    status: PurchasePaymentStatus | ''
    dateFrom: string
    dateTo: string
  },
) {
  const term = filters.search.trim().toLocaleLowerCase()
  return purchases.filter((purchase) => {
    const matchesText = !term || [
      purchase.reference,
      purchase.supplierName ?? 'walk-in',
      purchase.id,
    ].some((value) => value?.toLocaleLowerCase().includes(term))
    const matchesSupplier = !filters.supplierId
      || (filters.supplierId === 'walk-in' ? purchase.supplierId === null : purchase.supplierId === filters.supplierId)
    return matchesText
      && matchesSupplier
      && (!filters.status || purchase.paymentStatus === filters.status)
      && (!filters.dateFrom || purchase.purchasedOn >= filters.dateFrom)
      && (!filters.dateTo || purchase.purchasedOn <= filters.dateTo)
  })
}

export function sortPurchases(purchases: PurchaseRecord[], sort: PurchaseSort) {
  return [...purchases].sort((left, right) => {
    switch (sort) {
      case 'oldest':
        return left.purchasedOn.localeCompare(right.purchasedOn)
          || left.createdAt.localeCompare(right.createdAt)
      case 'total-high':
        return compareAmounts(right.totalAmount, left.totalAmount)
          || right.purchasedOn.localeCompare(left.purchasedOn)
      case 'total-low':
        return compareAmounts(left.totalAmount, right.totalAmount)
          || right.purchasedOn.localeCompare(left.purchasedOn)
      case 'supplier':
        return (left.supplierName ?? 'Walk-in').localeCompare(right.supplierName ?? 'Walk-in')
          || right.purchasedOn.localeCompare(left.purchasedOn)
      default:
        return right.purchasedOn.localeCompare(left.purchasedOn)
          || right.createdAt.localeCompare(left.createdAt)
    }
  })
}

function compareAmounts(left: number | string, right: number | string) {
  const leftAmount = toWholePurchaseAmount(left)
  const rightAmount = toWholePurchaseAmount(right)
  return leftAmount < rightAmount ? -1 : leftAmount > rightAmount ? 1 : 0
}
