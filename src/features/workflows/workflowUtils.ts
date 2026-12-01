import type { ExpenseCategory, FarmTask } from './workflowTypes'

export const expenseCategoryLabels: Record<ExpenseCategory, string> = {
  labor: 'Labor',
  utilities: 'Utilities',
  veterinary: 'Veterinary',
  transport: 'Transport',
  maintenance: 'Maintenance',
  other: 'Other',
}

export function formatWorkflowDate(value: string | null) {
  if (!value) return 'No date'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, 12))
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export function formatWorkflowMoney(value: string | bigint, currencyCode: string) {
  const amount = typeof value === 'bigint' ? value : BigInt(value)
  return `${currencyCode} ${new Intl.NumberFormat('en-UG', { maximumFractionDigits: 0 }).format(amount)}`
}

export function formatWorkflowQuantity(value: string, maximumFractionDigits = 3) {
  return new Intl.NumberFormat('en-UG', { maximumFractionDigits }).format(Number(value))
}

export function isWithinDateRange(value: string, dateFrom: string, dateTo: string) {
  return (!dateFrom || value >= dateFrom) && (!dateTo || value <= dateTo)
}

export function getDateInTimeZone(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value)
  const part = (type: 'year' | 'month' | 'day') => parts.find((entry) => entry.type === type)?.value
  const year = part('year')
  const month = part('month')
  const day = part('day')
  if (!year || !month || !day) throw new Error('The farm timezone did not produce a valid calendar date.')
  return `${year}-${month}-${day}`
}

export function isTaskOverdue(task: FarmTask, today = new Date().toISOString().slice(0, 10)) {
  return task.status === 'open' && task.dueOn !== null && task.dueOn < today
}

export function escapeCsv(value: string | number | null) {
  const text = value === null ? '' : String(value)
  return `"${text.replaceAll('"', '""')}"`
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null)[][]) {
  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
