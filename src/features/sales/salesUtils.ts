import type {
  SaleLineInput,
  SalePaymentStatus,
  SaleRecord,
  SaleSort,
  SaleSourceOption,
  SalesOptions,
  SalesSummary,
} from './model/salesTypes'

const maximumWholeAmount = 999_999_999_999_999_999n

export function toWholeAmount(value: number | string | bigint) {
  const text = String(value).trim()
  if (!/^-?\d+(?:\.0+)?$/.test(text)) {
    throw new Error('A money value was not a whole currency amount.')
  }
  return BigInt(text.split('.')[0])
}

export function quantityToMilli(value: number | string) {
  const text = String(value).trim()
  if (!/^\d+(?:\.\d{1,3})?$/.test(text)) {
    throw new Error('A sale quantity did not match the supported precision.')
  }
  const [whole, fraction = ''] = text.split('.')
  return BigInt(whole) * 1000n + BigInt((fraction + '000').slice(0, 3))
}

export function calculateSaleLineTotal(quantity: number | string, unitPrice: number | string) {
  const quantityMilli = quantityToMilli(quantity)
  const price = toWholeAmount(unitPrice)
  if (quantityMilli <= 0n || price < 0n) throw new Error('A sale line contained an invalid quantity or price.')
  return (quantityMilli * price + 500n) / 1000n
}

export function calculateSaleTotal(lines: Pick<SaleLineInput, 'quantity' | 'unitPrice'>[]) {
  return lines.reduce(
    (total, line) => total + calculateSaleLineTotal(line.quantity, line.unitPrice),
    0n,
  )
}

export function formatSaleMoney(value: number | string | bigint, currencyCode: string) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(toWholeAmount(value))
}

export function formatSaleDate(value: string) {
  const date = new Date(`${value}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

export function getSalePaymentStatus(
  totalAmount: number | string | bigint,
  paidAmount: number | string | bigint,
  balanceAmount: number | string | bigint,
): SalePaymentStatus {
  const total = toWholeAmount(totalAmount)
  const paid = toWholeAmount(paidAmount)
  const balance = toWholeAmount(balanceAmount)
  if (balance <= 0n && (total === 0n || paid >= total)) return 'settled'
  return paid > 0n ? 'partial' : 'unpaid'
}

export function summarizeSales(sales: SaleRecord[]): SalesSummary {
  const amounts = sales.reduce((summary, sale) => ({
    totalAmount: toWholeAmount(summary.totalAmount) + toWholeAmount(sale.totalAmount),
    paidAmount: toWholeAmount(summary.paidAmount) + toWholeAmount(sale.paidAmount),
    balanceAmount: toWholeAmount(summary.balanceAmount) + toWholeAmount(sale.balanceAmount),
  }), {
    totalAmount: 0n,
    paidAmount: 0n,
    balanceAmount: 0n,
  })
  return {
    saleCount: sales.length,
    totalAmount: amounts.totalAmount.toString(),
    paidAmount: amounts.paidAmount.toString(),
    balanceAmount: amounts.balanceAmount.toString(),
  }
}

export function filterSales(
  sales: SaleRecord[],
  filters: {
    search: string
    status: SalePaymentStatus | ''
    dateFrom: string
    dateTo: string
  },
) {
  const term = filters.search.trim().toLocaleLowerCase()
  return sales.filter((sale) => {
    const matchesText = !term || [
      sale.reference,
      sale.customerName ?? 'walk-in',
      sale.id,
    ].some((value) => value?.toLocaleLowerCase().includes(term))
    return matchesText
      && (!filters.status || sale.paymentStatus === filters.status)
      && (!filters.dateFrom || sale.soldOn >= filters.dateFrom)
      && (!filters.dateTo || sale.soldOn <= filters.dateTo)
  })
}

export function sortSales(sales: SaleRecord[], sort: SaleSort) {
  return [...sales].sort((left, right) => {
    switch (sort) {
      case 'oldest':
        return left.soldOn.localeCompare(right.soldOn) || left.createdAt.localeCompare(right.createdAt)
      case 'total-high':
        return compareAmounts(right.totalAmount, left.totalAmount) || right.soldOn.localeCompare(left.soldOn)
      case 'total-low':
        return compareAmounts(left.totalAmount, right.totalAmount) || right.soldOn.localeCompare(left.soldOn)
      case 'customer':
        return (left.customerName ?? 'Walk-in').localeCompare(right.customerName ?? 'Walk-in')
          || right.soldOn.localeCompare(left.soldOn)
      default:
        return right.soldOn.localeCompare(left.soldOn) || right.createdAt.localeCompare(left.createdAt)
    }
  })
}

function compareAmounts(left: number | string, right: number | string) {
  const leftAmount = toWholeAmount(left)
  const rightAmount = toWholeAmount(right)
  return leftAmount < rightAmount ? -1 : leftAmount > rightAmount ? 1 : 0
}

export function getSaleSourceOptions(options: SalesOptions, type: SaleLineInput['sourceType']) {
  const available: Record<SaleLineInput['sourceType'], SaleSourceOption[]> = {
    product: options.products,
    animal: options.animals,
    batch: options.batches,
  }
  return available[type]
}

export function validateSaleSourceAvailability(lines: SaleLineInput[], options: SalesOptions) {
  const errors = new Map<number, string>()
  const seen = new Set<string>()
  const requested = new Map<string, bigint>()

  lines.forEach((line, index) => {
    const key = `${line.sourceType}:${line.sourceId}`
    if (seen.has(key)) {
      errors.set(index, 'Choose each source only once; combine its quantity on one line.')
      return
    }
    seen.add(key)

    const source = getSaleSourceOptions(options, line.sourceType).find((option) => option.id === line.sourceId)
    if (!source) {
      errors.set(index, 'This source is no longer available. Choose another record.')
      return
    }
    const quantity = quantityToMilli(line.quantity)
    requested.set(key, (requested.get(key) ?? 0n) + quantity)
    if (line.sourceType === 'animal' && quantity !== 1000n) {
      errors.set(index, 'An individual animal sale must have a quantity of 1.')
    } else if (line.sourceType === 'batch' && quantity % 1000n !== 0n) {
      errors.set(index, 'Poultry batch quantities must be whole numbers.')
    } else if (quantity > quantityToMilli(source.available)) {
      errors.set(index, `Only ${source.available} ${source.unit ?? 'units'} are currently available.`)
    }
  })
  return errors
}

export function isSaleTotalWithinDatabaseLimit(value: bigint) {
  return value >= 0n && value <= maximumWholeAmount
}
