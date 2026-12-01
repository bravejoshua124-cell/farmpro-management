import { demoFarm, demoFarmId } from '../../farms/demo/farmDemoData'
import type { DemoInventoryStore } from '../../inventory/model/inventoryTypes'
import type { DemoLivestockStore } from '../../livestock/model/livestockTypes'
import type { DemoPoultryStore } from '../../poultry/model/poultryTypes'
import type { DemoPurchasesStore } from '../../purchases/model/purchaseTypes'
import type { DemoSalesStore } from '../../sales/model/salesTypes'
import type { DemoWorkflowStore } from '../../workflows/workflowTypes'
import { getDateInTimeZone } from '../../workflows/workflowUtils'

export interface DemoActivity {
  id: string
  module: 'Livestock' | 'Poultry' | 'Inventory' | 'Production' | 'Health' | 'Breeding' | 'Sales' | 'Purchases' | 'Expenses' | 'Tasks'
  title: string
  detail: string
  daysAgo: number
  date: string
}

export interface DemoTask {
  id: string
  title: string
  dueInDays: number
}

export interface DemoDashboardData {
  financial: {
    salesRecorded: string
    purchasesRecorded: string
    expensesRecorded: string
    cashReceived: string
    cashPaid: string
    receivables: string
    payables: string
  }
  indicators: {
    lowStockItems: number
    activeAnimals: number
    currentPoultry: number
    openTasks: number
    overdueTasks: number
  }
  livestock: { species: string; count: number }[]
  poultryBatches: { species: string; purpose: string; count: number }[]
  inventory: { name: string; onHand: string; reorder: string; isLow: boolean }[]
  production: { item: string; quantity: string; recorded: string }[]
  recentActivities: DemoActivity[]
  tasks: DemoTask[]
}

export function dashboardDemoPeriod(timeZone = demoFarm.timezone) {
  return new Intl.DateTimeFormat('en-UG', { month: 'long', year: 'numeric', timeZone }).format(new Date())
}

function sumWholeAmounts(values: string[]) {
  return values.reduce((total, value) => total + BigInt(value), 0n).toString()
}

function currentMonth(value: string, today: string) {
  return value.slice(0, 7) === today.slice(0, 7)
}

function dateOrdinal(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / 86_400_000
}

function daysFromToday(value: string, today: string) {
  return dateOrdinal(value) - dateOrdinal(today)
}

function titleCase(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function getDemoDashboardData(
  farmId: string | null,
  inventory: DemoInventoryStore | null,
  livestock: DemoLivestockStore | null,
  poultry: DemoPoultryStore | null,
  sales: DemoSalesStore | null,
  purchases: DemoPurchasesStore | null,
  workflows: DemoWorkflowStore | null,
  timeZone = demoFarm.timezone,
): DemoDashboardData | null {
  if (farmId !== demoFarmId || !inventory || !livestock || !poultry || !sales || !purchases || !workflows) return null

  const today = getDateInTimeZone(new Date(), timeZone)
  const monthSales = sales.sales.filter((sale) => currentMonth(sale.soldOn, today))
  const monthPurchases = purchases.purchases.filter((purchase) => currentMonth(purchase.purchasedOn, today))
  const monthExpenses = workflows.data.expenses.filter((expense) => currentMonth(expense.spentOn, today))
  const salePayments = sales.sales.flatMap((sale) => sales.getDetails(sale.id).payments)
  const purchasePayments = purchases.purchases.flatMap((purchase) => purchases.getDetails(purchase.id).payments)
  const monthPayments = [
    ...salePayments.filter((payment) => currentMonth(payment.paidOn, today)),
    ...purchasePayments.filter((payment) => currentMonth(payment.paidOn, today)),
    ...workflows.data.expensePayments.filter((payment) => currentMonth(payment.paidOn, today)),
  ]
  const activeAnimals = livestock.animals.filter((animal) => animal.status === 'active')
  const currentPoultry = poultry.batches.reduce((total, batch) => total + batch.currentCount, 0)
  const currentTasks = workflows.data.tasks.filter((task) => task.status === 'open')
  const inventoryRows = inventory.items.map((item) => ({
    name: item.name,
    onHand: `${new Intl.NumberFormat('en-UG', { maximumFractionDigits: 3 }).format(item.quantityOnHand)} ${item.unit}`,
    reorder: item.reorderLevel === null
      ? 'No minimum'
      : `${new Intl.NumberFormat('en-UG', { maximumFractionDigits: 3 }).format(item.reorderLevel)} ${item.unit}`,
    isLow: item.reorderLevel !== null && item.quantityOnHand <= item.reorderLevel,
  }))

  const activities: DemoActivity[] = [
    ...workflows.data.production.map((record) => ({
      id: record.id,
      module: 'Production' as const,
      title: 'Production recorded',
      detail: `${record.itemName} · ${record.quantity} ${record.unit}`,
      daysAgo: Math.max(0, -daysFromToday(record.recordedOn, today)),
      date: record.recordedOn,
    })),
    ...workflows.data.health.map((record) => ({
      id: record.id,
      module: 'Health' as const,
      title: `${titleCase(record.eventType)} recorded`,
      detail: `${record.targetLabel} · ${record.description}`,
      daysAgo: Math.max(0, -daysFromToday(record.recordedOn, today)),
      date: record.recordedOn,
    })),
    ...workflows.data.breeding.map((record) => ({
      id: record.id,
      module: 'Breeding' as const,
      title: `${titleCase(record.eventType)} recorded`,
      detail: record.damLabel,
      daysAgo: Math.max(0, -daysFromToday(record.eventDate, today)),
      date: record.eventDate,
    })),
    ...sales.sales.map((record) => ({
      id: record.id,
      module: 'Sales' as const,
      title: 'Sale recorded',
      detail: record.customerName ?? 'Walk-in sale',
      daysAgo: Math.max(0, -daysFromToday(record.soldOn, today)),
      date: record.soldOn,
    })),
    ...purchases.purchases.map((record) => ({
      id: record.id,
      module: 'Purchases' as const,
      title: 'Purchase recorded',
      detail: record.supplierName ?? 'Walk-in purchase',
      daysAgo: Math.max(0, -daysFromToday(record.purchasedOn, today)),
      date: record.purchasedOn,
    })),
    ...workflows.data.expenses.map((record) => ({
      id: record.id,
      module: 'Expenses' as const,
      title: 'Expense recorded',
      detail: record.description,
      daysAgo: Math.max(0, -daysFromToday(record.spentOn, today)),
      date: record.spentOn,
    })),
    ...inventory.items.flatMap((item) => inventory.getHistory(item.id).movements.map((movement) => ({
      id: movement.id,
      module: 'Inventory' as const,
      title: `${titleCase(movement.type)} recorded`,
      detail: `${item.name} · ${movement.quantityDelta > 0 ? '+' : ''}${movement.quantityDelta} ${item.unit}`,
      daysAgo: Math.max(0, -daysFromToday(movement.date, today)),
      date: movement.date,
    }))),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)

  return {
    financial: {
      salesRecorded: sumWholeAmounts(monthSales.map((sale) => sale.totalAmount)),
      purchasesRecorded: sumWholeAmounts(monthPurchases.map((purchase) => purchase.totalAmount)),
      expensesRecorded: sumWholeAmounts(monthExpenses.map((expense) => expense.amount)),
      cashReceived: sumWholeAmounts(monthPayments.filter((payment) => salePayments.some((salePayment) => salePayment.id === payment.id)).map((payment) => payment.amount)),
      cashPaid: sumWholeAmounts(monthPayments.filter((payment) => !salePayments.some((salePayment) => salePayment.id === payment.id)).map((payment) => payment.amount)),
      receivables: sumWholeAmounts(sales.sales.map((sale) => sale.balanceAmount)),
      payables: sumWholeAmounts(purchases.purchases.map((purchase) => purchase.balanceAmount)),
    },
    indicators: {
      lowStockItems: inventory.items.filter((item) => item.reorderLevel !== null && item.quantityOnHand <= item.reorderLevel).length,
      activeAnimals: activeAnimals.length,
      currentPoultry,
      openTasks: currentTasks.length,
      overdueTasks: currentTasks.filter((task) => task.dueOn !== null && task.dueOn < today).length,
    },
    livestock: [...new Set(activeAnimals.map((animal) => animal.species))].map((species) => ({
      species: titleCase(species),
      count: activeAnimals.filter((animal) => animal.species === species).length,
    })),
    poultryBatches: poultry.batches.map((batch) => ({
      species: titleCase(batch.species),
      purpose: titleCase(batch.purpose),
      count: batch.currentCount,
    })),
    inventory: inventoryRows.sort((a, b) => Number(b.isLow) - Number(a.isLow)).slice(0, 5),
    production: workflows.data.production.slice(0, 3).map((record) => ({
      item: record.itemName,
      quantity: `${record.quantity} ${record.unit}`,
      recorded: record.recordedOn,
    })),
    recentActivities: activities,
    tasks: currentTasks.slice().sort((a, b) => (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31')).slice(0, 4).map((task) => ({
      id: task.id,
      title: task.title,
      dueInDays: task.dueOn ? daysFromToday(task.dueOn, today) : 999,
    })),
  }
}
