import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { useFarm } from '../../app/providers/FarmProvider'
import { useWorkflows } from './WorkflowProvider'
import { WorkflowEmpty, WorkflowError, WorkflowLoading, WorkflowPage } from './WorkflowShared'
import { downloadCsv, expenseCategoryLabels, formatWorkflowDate, formatWorkflowMoney, formatWorkflowQuantity, isWithinDateRange } from './workflowUtils'
import type { ReportData } from './workflowTypes'

type ReportKey = keyof ReportData
type ExportRow = { id: string; date: string; values: (string | number | null)[] }

const reportLabels: Record<ReportKey, string> = {
  sales: 'Sales',
  purchases: 'Purchases',
  expenses: 'Expenses',
  payments: 'Payments',
  inventory: 'Inventory balances',
  animals: 'Livestock',
  poultry: 'Poultry',
  production: 'Production',
}

function reportRows(report: ReportData, key: ReportKey, currency: string): { columns: string[]; rows: ExportRow[] } {
  switch (key) {
    case 'sales':
      return { columns: ['Document date', 'Sale total', 'Paid', 'Outstanding'], rows: report.sales.map((row) => ({ id: row.id, date: row.soldOn, values: [formatWorkflowDate(row.soldOn), formatWorkflowMoney(row.totalAmount, currency), formatWorkflowMoney(row.paidAmount, currency), formatWorkflowMoney(row.balanceAmount, currency)] })) }
    case 'purchases':
      return { columns: ['Document date', 'Purchase total', 'Paid', 'Outstanding'], rows: report.purchases.map((row) => ({ id: row.id, date: row.purchasedOn, values: [formatWorkflowDate(row.purchasedOn), formatWorkflowMoney(row.totalAmount, currency), formatWorkflowMoney(row.paidAmount, currency), formatWorkflowMoney(row.balanceAmount, currency)] })) }
    case 'expenses':
      return { columns: ['Document date', 'Category', 'Amount', 'Paid', 'Outstanding'], rows: report.expenses.map((row) => ({ id: row.id, date: row.spentOn, values: [formatWorkflowDate(row.spentOn), expenseCategoryLabels[row.category], formatWorkflowMoney(row.amount, currency), formatWorkflowMoney(row.paidAmount, currency), formatWorkflowMoney(row.balanceAmount, currency)] })) }
    case 'payments':
      return { columns: ['Payment date', 'Payment amount', 'Target'], rows: report.payments.map((row) => ({ id: row.id, date: row.paidOn, values: [formatWorkflowDate(row.paidOn), formatWorkflowMoney(row.amount, currency), row.targetType] })) }
    case 'inventory':
      return { columns: ['Item', 'Category', 'Unit', 'On hand', 'Minimum level'], rows: report.inventory.map((row) => ({ id: row.id, date: '', values: [row.name, row.category, row.unit, `${formatWorkflowQuantity(row.quantityOnHand)} ${row.unit}`, row.reorderLevel === null ? '—' : `${formatWorkflowQuantity(row.reorderLevel)} ${row.unit}`] })) }
    case 'animals':
      return { columns: ['Species', 'Status'], rows: report.animals.map((row) => ({ id: row.id, date: '', values: [row.species, row.status] })) }
    case 'poultry':
      return { columns: ['Species', 'Purpose', 'Current count'], rows: report.poultry.map((row) => ({ id: row.id, date: '', values: [row.species, row.purpose, formatWorkflowQuantity(row.currentCount, 0)] })) }
    case 'production':
      return { columns: ['Recorded date', 'Product', 'Quantity'], rows: report.production.map((row) => ({ id: row.id, date: row.recordedOn, values: [formatWorkflowDate(row.recordedOn), row.itemName, formatWorkflowQuantity(row.quantity)] })) }
  }
}

export function ReportsPage() {
  const { data, status, error, refresh, demoMode } = useWorkflows()
  const { farm } = useFarm()
  const [key, setKey] = useState<ReportKey>('sales')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const report = data.report
  const config = useMemo(() => report ? reportRows(report, key, farm?.currencyCode ?? '—') : null, [farm?.currencyCode, key, report])
  const rows = useMemo(() => (config?.rows ?? []).filter((row) => !row.date || isWithinDateRange(row.date, dateFrom, dateTo)), [config, dateFrom, dateTo])
  const usesDates = ['sales', 'purchases', 'expenses', 'payments', 'production'].includes(key)
  const exportRows = () => {
    if (!config) return
    const csvRows = rows.map((row) => row.values)
    downloadCsv(`farmpro-${key}-${new Date().toISOString().slice(0, 10)}.csv`, config.columns, csvRows)
  }
  return (
    <WorkflowPage demoMode={demoMode} title="Reports & exports" description="Review farm records directly from existing balance views and transaction queries.">
      {status === 'loading' ? <WorkflowLoading label="reports" />
        : status === 'error' ? <WorkflowError title="Reports could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : !report ? <WorkflowEmpty title="Report data is unavailable" description="Refresh to retry the farm-scoped report queries." />
            : <>
              <section className="livestock-records sales-records workflow-report-controls" aria-label="Report filters">
                <div className="workflow-filter-row"><label><span>Report</span><select aria-label="Report type" value={key} onChange={(event) => setKey(event.target.value as ReportKey)}>{Object.entries(reportLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  {usesDates && <><label className="sales-date-filter"><span>From</span><input aria-label="Report from date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label><label className="sales-date-filter"><span>To</span><input aria-label="Report to date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label></>}
                  <button className="button button-secondary" type="button" onClick={exportRows} disabled={rows.length === 0}><Download size={17} aria-hidden="true" /> Export CSV</button>
                </div>
                <p className="workflow-report-note">Showing {rows.length} source records. Financial totals and balances are read from the database views; livestock acquisition costs are excluded.</p>
              </section>
              {rows.length === 0 ? <WorkflowEmpty title={`No ${reportLabels[key].toLowerCase()} to show`} description={usesDates ? 'No records fall in this date range. Adjust the dates or choose another report.' : 'No records are available for this report.'} />
                : <>
                  <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">{reportLabels[key]} report</caption><thead><tr>{config?.columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={row.id}>{row.values.map((value, index) => <td key={`${row.id}-${index}`} className={typeof value === 'string' && value.startsWith(`${farm?.currencyCode ?? '—'} `) ? 'sales-amount' : ''}>{value}</td>)}</tr>)}</tbody></table></div>
                  <ul className="sales-mobile-list" aria-label={`${reportLabels[key]} report`}>{rows.map((row) => <li key={row.id}><div className="sales-mobile-record">{row.values.map((value, index) => <span className={index === 0 ? 'sales-mobile-title' : ''} key={`${row.id}-${index}`}>{index === 0 ? <strong>{value}</strong> : value}</span>)}</div></li>)}</ul>
                </>}
            </>}
    </WorkflowPage>
  )
}
