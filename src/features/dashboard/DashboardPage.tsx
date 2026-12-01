import { useEffect, useState } from 'react'
import { ArrowRight, BarChart3, CircleHelp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { useFarm } from '../../app/providers/FarmProvider'
import { getWorkflowData } from '../workflows/workflowApi'
import type { FarmTask, ReportData } from '../workflows/workflowTypes'
import { formatWorkflowDate, getDateInTimeZone, isTaskOverdue } from '../workflows/workflowUtils'
import { appModules } from '../modules/modules'
import './dashboard.css'
import '../livestock/livestock.css'

type DashboardLoadState = 'loading' | 'ready' | 'error'

function DashboardLoading() {
  return (
    <section className="dashboard-content" aria-live="polite">
      <div className="livestock-loading" aria-label="Loading farm overview">
        <span className="livestock-skeleton livestock-skeleton-wide" />
        <span className="livestock-skeleton" />
        <span className="livestock-skeleton" />
      </div>
    </section>
  )
}

function LiveMetric({ label, value, detail, to }: { label: string; value: string; detail: string; to: string }) {
  return (
    <Link className="dashboard-metric" to={to}>
      <span className="dashboard-metric-label">{label}</span>
      <strong>{value}</strong>
      <span className="dashboard-metric-detail">{detail}</span>
    </Link>
  )
}

function DashboardError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <section className="content-card state-card state-card-error" role="alert">
      <span className="state-icon state-icon-error"><CircleHelp size={22} aria-hidden="true" /></span>
      <div className="state-copy"><h2>We couldn’t load your farm overview.</h2><p className="muted-copy">{message}</p><button className="button button-secondary" type="button" onClick={retry}>Try again</button></div>
    </section>
  )
}

export function DashboardPage() {
  const { client } = useAuth()
  const { farm, status: farmStatus, error: farmError, refresh: refreshFarm } = useFarm()
  const [state, setState] = useState<DashboardLoadState>('loading')
  const [report, setReport] = useState<ReportData | null>(null)
  const [tasks, setTasks] = useState<FarmTask[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (farmStatus === 'loading') {
      setState('loading')
      return
    }
    if (farmStatus === 'error') {
      setState('error')
      return
    }
    if (!client || !farm) {
      setState('error')
      return
    }
    let active = true
    setState('loading')
    setLoadError(null)
    Promise.all([
      getWorkflowData(client, farm.id, 'reports'),
      getWorkflowData(client, farm.id, 'tasks'),
    ]).then(([reportData, taskData]) => {
      if (!active) return
      if (!reportData.report) {
        setLoadError('The report query did not return farm data.')
        setState('error')
        return
      }
      setReport(reportData.report)
      setTasks(taskData.tasks)
      setState('ready')
    }).catch((cause: unknown) => {
      if (!active) return
      setLoadError(cause instanceof Error ? cause.message : 'The farm overview query failed.')
      setState('error')
    })
    return () => { active = false }
  }, [client, farm, farmStatus, refreshKey])

  if (farmStatus === 'loading' || state === 'loading') return <DashboardLoading />
  if (farmStatus === 'error') return <DashboardError message={farmError ?? 'Your farm could not be loaded.'} retry={refreshFarm} />
  if (!farm) {
    return (
      <section className="dashboard-empty content-card">
        <h2>Set up your farm</h2>
        <p className="empty-description">Add your farm name, currency, and timezone to create a workspace for your records.</p>
        <Link className="button button-secondary" to="/farms">Start farm setup <ArrowRight size={17} aria-hidden="true" /></Link>
      </section>
    )
  }
  if (state === 'error' || !report) {
    return <DashboardError message={loadError ?? 'Check your connection and permissions, then retry the farm-scoped report and task queries.'} retry={() => setRefreshKey((key) => key + 1)} />
  }

  const today = getDateInTimeZone(new Date(), farm.timezone)
  const currentMonth = today.slice(0, 7)
  const monthSales = report.sales.filter((row) => row.soldOn.slice(0, 7) === currentMonth).length
  const monthPurchases = report.purchases.filter((row) => row.purchasedOn.slice(0, 7) === currentMonth).length
  const monthExpenses = report.expenses.filter((row) => row.spentOn.slice(0, 7) === currentMonth).length
  const monthPayments = report.payments.filter((row) => row.paidOn.slice(0, 7) === currentMonth).length
  const lowStock = report.inventory.filter((item) => item.reorderLevel !== null && Number(item.quantityOnHand) <= Number(item.reorderLevel)).length
  const activeAnimals = report.animals.filter((animal) => animal.status === 'active').length
  const openTasks = tasks.filter((task) => task.status === 'open')
  const overdueTasks = openTasks.filter((task) => isTaskOverdue(task, today))
  const recent = [
    ...report.sales.map((row) => ({ id: row.id, type: 'Sale', date: row.soldOn, to: `/sales/${row.id}` })),
    ...report.purchases.map((row) => ({ id: row.id, type: 'Purchase', date: row.purchasedOn, to: `/purchases/${row.id}` })),
    ...report.expenses.map((row) => ({ id: row.id, type: 'Expense', date: row.spentOn, to: `/finance/${row.id}` })),
    ...report.production.map((row) => ({ id: row.id, type: 'Production', date: row.recordedOn, to: `/production/${row.id}` })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  const modules = appModules.filter((module) => !['/dashboard', '/farms'].includes(module.path))

  return (
    <div className="dashboard-content">
      <header className="dashboard-heading">
        <div><p className="dashboard-date">{new Intl.DateTimeFormat('en-UG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: farm.timezone }).format(new Date())}</p><h2>{farm.name} overview</h2><p className="dashboard-intro">Farm-scoped activity and current operational indicators.</p></div>
        <div className="dashboard-quick-actions" aria-label="Farm module shortcuts">
          <Link to="/sales">Sales</Link><Link to="/purchases">Purchases</Link><Link to="/inventory">Inventory</Link><Link to="/tasks">Tasks</Link>
        </div>
      </header>

      <section className="dashboard-section" aria-labelledby="financial-activity-heading">
        <div className="dashboard-section-heading"><div><h3 id="financial-activity-heading">Financial activity this month</h3></div><p>Document and payment dates are shown separately in each register.</p></div>
        <div className="dashboard-metric-grid dashboard-financial-grid">
          <LiveMetric label="Sales" value={String(monthSales)} detail="Documents dated this month" to="/sales" />
          <LiveMetric label="Purchases" value={String(monthPurchases)} detail="Documents dated this month" to="/purchases" />
          <LiveMetric label="Expenses" value={String(monthExpenses)} detail="Documents dated this month" to="/finance" />
          <LiveMetric label="Payments" value={String(monthPayments)} detail="Payments dated this month" to="/finance/payments" />
        </div>
      </section>

      <section className="dashboard-section" aria-labelledby="farm-indicators-heading">
        <div className="dashboard-section-heading"><div><h3 id="farm-indicators-heading">Current farm indicators</h3></div><p>Balances come from database views; no client-side stock or financial totals.</p></div>
        <div className="dashboard-metric-grid dashboard-indicator-grid">
          <LiveMetric label="Low-stock items" value={String(lowStock)} detail="At or below minimum level" to="/inventory" />
          <LiveMetric label="Active animals" value={String(activeAnimals)} detail="Individual livestock" to="/livestock" />
          <LiveMetric label="Poultry" value={String(report.poultry.reduce((count, batch) => count + Number(batch.currentCount), 0))} detail="Birds across batches" to="/poultry" />
          <LiveMetric label="Open tasks" value={String(openTasks.length)} detail={`${overdueTasks.length} overdue`} to="/tasks" />
        </div>
      </section>

      <div className="dashboard-lower-grid">
        <section className="dashboard-panel" aria-labelledby="recent-records-heading">
          <div className="dashboard-section-heading dashboard-panel-title-row"><div><h3 id="recent-records-heading">Recent documents</h3></div><Link className="dashboard-text-link" to="/reports">Reports <ArrowRight size={15} aria-hidden="true" /></Link></div>
          {recent.length === 0 ? <p className="dashboard-footnote">No sales, purchases, expenses, or production have been recorded yet.</p> : <ul className="dashboard-activity-list">{recent.map((row) => <li key={`${row.type}-${row.id}`}><span className="activity-rail" aria-hidden="true" /><div><span className="activity-module">{row.type}</span><strong><Link to={row.to}>{row.type} record</Link></strong></div><time>{formatWorkflowDate(row.date)}</time></li>)}</ul>}
        </section>
        <section className="dashboard-panel" aria-labelledby="modules-heading">
          <div className="dashboard-section-heading dashboard-panel-title-row"><div><h3 id="modules-heading">Farm modules</h3></div><BarChart3 size={18} aria-hidden="true" /></div>
          <div className="dashboard-module-links">{modules.map((module) => <Link key={module.path} to={module.path}><module.icon size={17} aria-hidden="true" /><span>{module.shortTitle}</span><ArrowRight size={15} aria-hidden="true" /></Link>)}</div>
        </section>
      </div>
    </div>
  )
}
