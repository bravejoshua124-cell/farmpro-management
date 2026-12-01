import { useMemo } from 'react'
import {
  ArrowRight,
  Beef,
  Boxes,
  CheckSquare,
  CircleAlert,
  Egg,
  PackageCheck,
  Receipt,
  ShoppingCart,
  Sprout,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useFarm } from '../../app/providers/FarmProvider'
import {
  dashboardDemoPeriod,
  getDemoDashboardData,
  type DemoActivity,
  type DemoTask,
} from './demo/dashboardDemoData'
import { useDemoInventory } from '../inventory/demo/DemoInventoryProvider'
import { useDemoLivestock } from '../livestock/demo/DemoLivestockProvider'
import { useDemoPoultry } from '../poultry/demo/DemoPoultryProvider'
import { useDemoPurchases } from '../purchases/demo/DemoPurchasesProvider'
import { useDemoSales } from '../sales/demo/DemoSalesProvider'
import { useDemoWorkflows } from '../workflows/demo/DemoWorkflowsProvider'
import { getDateInTimeZone } from '../workflows/workflowUtils'
import './dashboard.css'

const demoPath = '/dashboard-demo'

function modulePath(path: string) {
  return `${demoPath}${path}`
}

function formatMoney(amount: string, currencyCode: string) {
  const wholeUnits = new Intl.NumberFormat('en-UG', { maximumFractionDigits: 0 }).format(BigInt(amount))
  return `${currencyCode} ${wholeUnits}`
}

function dateAtOffset(offset: number, today: string) {
  const date = new Date(`${today}T12:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date
}

function formatDate(date: Date, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('en-UG', { ...options, timeZone: 'UTC' }).format(date)
}

function greeting(timeZone: string) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date()))
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function FarmEmptyState() {
  return (
    <section className="dashboard-state content-card" aria-labelledby="no-farms-title">
      <span className="dashboard-state-icon"><Sprout size={24} aria-hidden="true" /></span>
      <p className="eyebrow">Farm workspace</p>
      <h2 id="no-farms-title">Set up your farm</h2>
      <p className="empty-description">
        Add your farm name, currency, and timezone to create the workspace for your records.
      </p>
      <Link className="button button-primary" to={modulePath('/farms')}>Start farm setup <ArrowRight size={17} /></Link>
    </section>
  )
}

function DemoBanner() {
  return (
    <div className="demo-data-banner" role="note">
      <span className="demo-data-mark" aria-hidden="true"><CircleAlert size={16} /></span>
      <div>
        <strong>Development demo data</strong>
        <span>Fictional examples for preview only. These are not farm records and no Supabase data is connected.</span>
      </div>
    </div>
  )
}

function DashboardHeader({ farmName, timeZone }: { farmName: string; timeZone: string }) {
  const today = new Intl.DateTimeFormat('en-UG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date())
  return (
    <section className="dashboard-heading">
      <div>
        <p className="dashboard-date">{today}</p>
        <h2>{greeting(timeZone)}, {farmName}</h2>
        <p className="dashboard-intro">Here’s what’s happening across your farm.</p>
      </div>
      <div className="dashboard-quick-actions" aria-label="Quick links to farm modules">
        <Link to={modulePath('/sales')}><ShoppingCart size={16} aria-hidden="true" /><span>Sales</span></Link>
        <Link to={modulePath('/livestock')}><Beef size={16} aria-hidden="true" /><span>Livestock</span></Link>
        <Link to={modulePath('/inventory')}><Boxes size={16} aria-hidden="true" /><span>Inventory</span></Link>
        <Link to={modulePath('/tasks')}><CheckSquare size={16} aria-hidden="true" /><span>Tasks</span></Link>
      </div>
    </section>
  )
}

function SummaryMetric({
  label,
  value,
  detail,
  to,
  tone = 'plain',
}: {
  label: string
  value: string
  detail?: string
  to: string
  tone?: 'plain' | 'attention'
}) {
  return (
    <Link className={`dashboard-metric dashboard-metric-${tone}`} to={to}>
      <span className="dashboard-metric-label">{label}</span>
      <strong>{value}</strong>
      {detail && <span className="dashboard-metric-detail">{detail}</span>}
    </Link>
  )
}

function SummarySection({
  data,
  currencyCode,
  period,
}: {
  data: NonNullable<ReturnType<typeof getDemoDashboardData>>
  currencyCode: string
  period: string
}) {
  const financialMetrics = [
    { label: 'Sales recorded', value: formatMoney(data.financial.salesRecorded, currencyCode), to: '/sales' },
    { label: 'Purchases recorded', value: formatMoney(data.financial.purchasesRecorded, currencyCode), to: '/purchases' },
    { label: 'Operating expenses', value: formatMoney(data.financial.expensesRecorded, currencyCode), to: '/finance' },
    { label: 'Cash received', value: formatMoney(data.financial.cashReceived, currencyCode), detail: 'By payment date', to: '/sales' },
    { label: 'Cash paid', value: formatMoney(data.financial.cashPaid, currencyCode), detail: 'By payment date', to: '/finance' },
    { label: 'Current receivables', value: formatMoney(data.financial.receivables, currencyCode), detail: 'Current balance', to: '/sales' },
    { label: 'Current payables', value: formatMoney(data.financial.payables, currencyCode), detail: 'Current balance', to: '/purchases' },
  ]
  const operationalMetrics = [
    { label: 'Low-stock items', value: String(data.indicators.lowStockItems), detail: 'At or below reorder level', to: '/inventory', tone: 'attention' as const },
    { label: 'Active animals', value: String(data.indicators.activeAnimals), detail: 'Individual livestock', to: '/livestock', tone: 'plain' as const },
    { label: 'Current poultry', value: String(data.indicators.currentPoultry), detail: 'Birds across batches', to: '/poultry', tone: 'plain' as const },
    { label: 'Open tasks', value: String(data.indicators.openTasks), detail: `${data.indicators.overdueTasks} overdue`, to: '/tasks', tone: data.indicators.overdueTasks ? 'attention' as const : 'plain' as const },
  ]

  return (
    <>
      <section className="dashboard-section" aria-labelledby="financial-heading">
        <div className="dashboard-section-heading">
          <div><p className="eyebrow">Financial overview</p><h3 id="financial-heading">{period}</h3></div>
          <p>Activity uses transaction dates; balances are current.</p>
        </div>
        <div className="dashboard-metric-grid dashboard-financial-grid">
          {financialMetrics.map((metric) => <SummaryMetric key={metric.label} {...metric} to={modulePath(metric.to)} />)}
        </div>
      </section>

      <section className="dashboard-section" aria-labelledby="farm-indicators-heading">
        <div className="dashboard-section-heading">
          <div><p className="eyebrow">Farm indicators</p><h3 id="farm-indicators-heading">At a glance</h3></div>
          <p>Current records and open work</p>
        </div>
        <div className="dashboard-metric-grid dashboard-indicator-grid">
          {operationalMetrics.map((metric) => <SummaryMetric key={metric.label} {...metric} to={modulePath(metric.to)} />)}
        </div>
      </section>
    </>
  )
}

function OverviewCard({
  title,
  eyebrow,
  icon,
  to,
  children,
}: {
  title: string
  eyebrow: string
  icon: ReactNode
  to: string
  children: ReactNode
}) {
  return (
    <section className="dashboard-panel" aria-labelledby={`panel-${title.toLowerCase().replaceAll(' ', '-')}`}>
      <div className="dashboard-panel-heading">
        <span className="dashboard-panel-icon" aria-hidden="true">{icon}</span>
        <div><p className="eyebrow">{eyebrow}</p><h3 id={`panel-${title.toLowerCase().replaceAll(' ', '-')}`}>{title}</h3></div>
        <Link className="dashboard-panel-link" to={to} aria-label={`Open ${title}`}><ArrowRight size={17} /></Link>
      </div>
      {children}
    </section>
  )
}

function ModuleOverviews({ data }: { data: NonNullable<ReturnType<typeof getDemoDashboardData>> }) {
  return (
    <div className="dashboard-overview-grid">
      <OverviewCard title="Livestock" eyebrow="Individual animals" icon={<Beef size={19} />} to={modulePath('/livestock')}>
        <div className="dashboard-list">
          {data.livestock.map((entry) => <div className="dashboard-data-row" key={entry.species}><span>{entry.species}</span><strong>{entry.count}</strong></div>)}
        </div>
        <p className="dashboard-footnote">Active animal count is derived from health and sale history.</p>
      </OverviewCard>

      <OverviewCard title="Poultry" eyebrow="Batch overview" icon={<Egg size={19} />} to={modulePath('/poultry')}>
        <div className="dashboard-list">
          {data.poultryBatches.map((entry) => <div className="dashboard-data-row" key={`${entry.species}-${entry.purpose}`}><span>{entry.species} <small>· {entry.purpose}</small></span><strong>{entry.count}</strong></div>)}
        </div>
        <p className="dashboard-footnote">Current count includes recorded events and birds sold.</p>
      </OverviewCard>

      <OverviewCard title="Inventory" eyebrow="Stock on hand" icon={<Boxes size={19} />} to={modulePath('/inventory')}>
        <div className="dashboard-list">
          {data.inventory.map((item) => <div className="dashboard-data-row dashboard-inventory-row" key={item.name}>
            <span>{item.name}{item.isLow && <small className="stock-warning">Low · reorder at {item.reorder}</small>}</span>
            <strong>{item.onHand}</strong>
          </div>)}
        </div>
        <p className="dashboard-footnote">Reorder levels are set per inventory item.</p>
      </OverviewCard>

      <OverviewCard title="Production" eyebrow="Recorded output" icon={<PackageCheck size={19} />} to={modulePath('/production')}>
        <div className="dashboard-list">
          {data.production.map((entry) => <div className="dashboard-data-row" key={entry.item}>
            <span>{entry.item}<small>{entry.recorded}</small></span><strong>{entry.quantity}</strong>
          </div>)}
        </div>
        <p className="dashboard-footnote">Production records remain linked to their source item and animal or batch.</p>
      </OverviewCard>
    </div>
  )
}

function activityDate(activity: DemoActivity) {
  if (activity.daysAgo === 0) return 'Today'
  if (activity.daysAgo === 1) return 'Yesterday'
  return formatDate(new Date(`${activity.date.slice(0, 10)}T12:00:00.000Z`))
}

function taskDueLabel(task: DemoTask, today: string) {
  if (task.dueInDays < 0) return `Overdue · ${Math.abs(task.dueInDays)} day${task.dueInDays === -1 ? '' : 's'}`
  if (task.dueInDays === 0) return 'Due today'
  if (task.dueInDays === 1) return 'Due tomorrow'
  return `Due ${formatDate(dateAtOffset(task.dueInDays, today))}`
}

function ActivityAndTasks({ data, today }: { data: NonNullable<ReturnType<typeof getDemoDashboardData>>; today: string }) {
  return (
    <div className="dashboard-lower-grid">
      <section className="dashboard-panel dashboard-feed-panel" aria-labelledby="recent-activity-heading">
        <div className="dashboard-section-heading dashboard-panel-title-row">
          <div><p className="eyebrow">From your farm records</p><h3 id="recent-activity-heading">Recent farm activities</h3></div>
          <Link className="dashboard-text-link" to={modulePath('/reports')}>Reports <ArrowRight size={15} /></Link>
        </div>
        <ol className="dashboard-activity-list">
          {data.recentActivities.map((activity) => (
            <li key={activity.id}>
              <span className="activity-rail" aria-hidden="true" />
              <div><span className="activity-module">{activity.module}</span><strong>{activity.title}</strong><span className="activity-detail">{activity.detail}</span></div>
              <time dateTime={`${activity.date.slice(0, 10)}T12:00:00.000Z`}>{activityDate(activity)}</time>
            </li>
          ))}
        </ol>
      </section>

      <section className="dashboard-panel dashboard-task-panel" aria-labelledby="upcoming-tasks-heading">
        <div className="dashboard-section-heading dashboard-panel-title-row">
          <div><p className="eyebrow">Tasks and Activities</p><h3 id="upcoming-tasks-heading">Upcoming reminders</h3></div>
          <Link className="dashboard-panel-link" to={modulePath('/tasks')} aria-label="Open Tasks and Activities"><ArrowRight size={17} /></Link>
        </div>
        <ul className="dashboard-task-list">
          {data.tasks.map((task) => (
            <li key={task.id} className={task.dueInDays < 0 ? 'dashboard-task-overdue' : ''}>
              <span className="task-check" aria-hidden="true"><CheckSquare size={17} /></span>
              <div><strong>{task.title}</strong><span>{taskDueLabel(task, today)}</span></div>
            </li>
          ))}
        </ul>
        <Link className="dashboard-text-link task-all-link" to={modulePath('/tasks')}>View all tasks <ArrowRight size={15} /></Link>
      </section>
    </div>
  )
}

function EmptyRecords({ farmName }: { farmName: string }) {
  return (
    <section className="dashboard-no-records content-card" aria-labelledby="empty-records-heading">
      <span className="dashboard-state-icon"><Sprout size={24} aria-hidden="true" /></span>
      <div>
        <p className="eyebrow">{farmName}</p>
        <h3 id="empty-records-heading">No recorded activity yet</h3>
        <p>There are no dashboard figures to show for this empty development farm. Start with a farm module when its workflow is available.</p>
      </div>
      <div className="empty-module-links" aria-label="Explore farm modules">
        <Link to={modulePath('/farms')}>Farm Management <ArrowRight size={15} /></Link>
        <Link to={modulePath('/livestock')}>Livestock <ArrowRight size={15} /></Link>
        <Link to={modulePath('/poultry')}>Poultry <ArrowRight size={15} /></Link>
        <Link to={modulePath('/inventory')}>Inventory <ArrowRight size={15} /></Link>
      </div>
    </section>
  )
}

export function DashboardDemoPage() {
  const { farm, status } = useFarm()
  const inventory = useDemoInventory()
  const livestock = useDemoLivestock()
  const poultry = useDemoPoultry()
  const purchases = useDemoPurchases()
  const sales = useDemoSales()
  const workflows = useDemoWorkflows()
  const data = useMemo(() => getDemoDashboardData(farm?.id ?? null, inventory, livestock, poultry, sales, purchases, workflows, farm?.timezone), [
    farm?.id,
    farm?.timezone,
    inventory,
    livestock,
    poultry,
    purchases,
    sales,
    workflows,
  ])

  if (status === 'empty' || !farm) {
    return <div className="dashboard-content dashboard-demo-page"><DemoBanner /><FarmEmptyState /></div>
  }

  return (
    <div className="dashboard-content dashboard-demo-page">
      <DemoBanner />
      <DashboardHeader farmName={farm.name} timeZone={farm.timezone} />
      {data && farm.currencyCode ? (
        <>
          <SummarySection data={data} currencyCode={farm.currencyCode} period={dashboardDemoPeriod(farm.timezone)} />
          <ModuleOverviews data={data} />
          <ActivityAndTasks data={data} today={getDateInTimeZone(new Date(), farm.timezone)} />
        </>
      ) : <EmptyRecords farmName={farm.name} />}
      <p className="dashboard-source-note"><Receipt size={14} aria-hidden="true" /> Financial activity is grouped by the relevant document or payment date. Outstanding balances are current.</p>
    </div>
  )
}
