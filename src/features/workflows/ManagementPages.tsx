import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, Plus, Search, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { getWorkflowErrorMessage, useWorkflows } from './WorkflowProvider'
import { fieldError, WorkflowEmpty, WorkflowError, WorkflowLoading, WorkflowPage, WorkflowValidationSummary } from './WorkflowShared'
import { formatWorkflowDate, getDateInTimeZone, isTaskOverdue } from './workflowUtils'
import { counterpartySchema, taskSchema } from './workflowSchemas'
import type { CounterpartyRole } from './workflowTypes'

export function TasksPage() {
  const { data, status, error, refresh, demoMode, pathPrefix, setTaskStatus, deleteTask } = useWorkflows()
  const { farm } = useFarm()
  const today = getDateInTimeZone(new Date(), farm?.timezone ?? 'UTC')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'open' | 'done' | 'overdue'>('open')
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyTask, setBusyTask] = useState<string | null>(null)
  const rows = useMemo(() => data.tasks.filter((task) => (
    `${task.title} ${task.description ?? ''}`.toLowerCase().includes(search.toLowerCase())
    && (filter === 'all' || (filter === 'overdue' ? isTaskOverdue(task, today) : task.status === filter))
  )).sort((a, b) => {
    if (!a.dueOn) return b.dueOn ? 1 : a.title.localeCompare(b.title)
    if (!b.dueOn) return -1
    return a.dueOn.localeCompare(b.dueOn)
  }), [data.tasks, filter, search, today])

  const changeStatus = async (id: string, next: 'open' | 'done') => {
    setActionError(null)
    setBusyTask(id)
    try { await setTaskStatus(id, next) } catch (cause) { setActionError(getWorkflowErrorMessage(cause)) } finally { setBusyTask(null) }
  }
  const remove = async (id: string, title: string) => {
    if (!window.confirm(`Delete “${title}”? This task will be permanently removed.`)) return
    setActionError(null)
    setBusyTask(id)
    try { await deleteTask(id) } catch (cause) { setActionError(getWorkflowErrorMessage(cause)) } finally { setBusyTask(null) }
  }

  return (
    <WorkflowPage demoMode={demoMode} title="Tasks" description="Plan and track the farm's due work." action={<Link className="button button-primary" to={`${pathPrefix}/new`}><Plus size={17} aria-hidden="true" /> Add task</Link>}>
      <div className="workflow-tally" aria-live="polite"><strong>{rows.length}</strong><span>{filter === 'all' ? 'tasks' : `${filter} tasks`}</span></div>
      {status === 'loading' ? <WorkflowLoading label="tasks" />
        : status === 'error' ? <WorkflowError title="Tasks could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : data.tasks.length === 0 ? <WorkflowEmpty title="No tasks yet" description="Add a task to keep upcoming farm work visible." action={<Link className="button button-primary" to={`${pathPrefix}/new`}>Add task</Link>} />
            : <section className="livestock-records sales-records" aria-label="Farm tasks">
              <div className="workflow-filter-row"><label className="livestock-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search tasks</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search task title or details" /></label>
                <label><span className="sr-only">Filter tasks</span><select aria-label="Filter tasks" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}><option value="open">Open</option><option value="overdue">Overdue</option><option value="done">Completed</option><option value="all">All tasks</option></select></label>
              </div>
              {actionError && <p className="workflow-form-error" role="alert">{actionError}</p>}
              {rows.length === 0 ? <WorkflowEmpty title="No tasks match this view" description="Change the filter or search, or add a new task." /> : <ul className="workflow-task-list">{rows.map((task) => <li key={task.id} className={task.status === 'done' ? 'is-complete' : ''}>
                <div className="workflow-task-copy"><h3>{task.title}</h3>{task.description && <p>{task.description}</p>}<span>{task.dueOn ? `Due ${formatWorkflowDate(task.dueOn)}` : 'No due date'}{isTaskOverdue(task, today) && <strong className="workflow-overdue"> · Overdue</strong>}</span></div>
                <div className="workflow-task-actions"><Link className="livestock-secondary-link" to={`${pathPrefix}/${task.id}/edit`}>Edit</Link>{task.status === 'open' ? <button className="button button-secondary" type="button" disabled={busyTask === task.id} onClick={() => void changeStatus(task.id, 'done')}><Check size={16} aria-hidden="true" />Complete</button> : <button className="button button-secondary" type="button" disabled={busyTask === task.id} onClick={() => void changeStatus(task.id, 'open')}>Reopen</button>}<button className="workflow-icon-button" type="button" aria-label={`Delete ${task.title}`} disabled={busyTask === task.id} onClick={() => void remove(task.id, task.title)}><Trash2 size={17} aria-hidden="true" /></button></div>
              </li>)}</ul>}
            </section>}
    </WorkflowPage>
  )
}

export function TaskFormPage() {
  const { data, status, error, refresh, demoMode, pathPrefix, saveTask } = useWorkflows()
  const navigate = useNavigate()
  const { taskId } = useParams()
  const task = data.tasks.find((entry) => entry.id === taskId)
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [dueOn, setDueOn] = useState(task?.dueOn ?? '')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!task) return
    setTitle(task.title)
    setDescription(task.description ?? '')
    setDueOn(task.dueOn ?? '')
  }, [task])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = taskSchema.safeParse({ title, description, dueOn })
    if (!parsed.success) { setIssues(parsed.error.issues); setShowErrorSummary(true); return }
    setIssues([])
    setShowErrorSummary(false)
    setSaveError(null)
    setSaving(true)
    try {
      await saveTask({ title: parsed.data.title, description: parsed.data.description || null, dueOn: parsed.data.dueOn || null }, taskId)
      navigate(pathPrefix)
    } catch (cause) { setSaveError(getWorkflowErrorMessage(cause)) } finally { setSaving(false) }
  }
  const errorFor = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'task-title', label: 'Title', message: errorFor('title') },
    { id: 'task-due', label: 'Due date', message: errorFor('dueOn') },
  ]
  return (
    <WorkflowPage demoMode={demoMode} title={taskId ? 'Edit task' : 'Add task'} description="Tasks support a title, description, due date, and open or completed status.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to tasks</Link>
      {taskId && status === 'loading' ? <WorkflowLoading label="task details" /> : taskId && status === 'error' ? <WorkflowError title="Task could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} /> : taskId && !task ? <WorkflowEmpty title="Task not found" description="This task is not available in the current farm." /> : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={(event) => void submit(event)}>
        <WorkflowValidationSummary items={validationItems} title="Review these fields before saving." visible={showErrorSummary} />
        <section className="livestock-form-section"><header><h3>Task details</h3></header><div className="livestock-form-grid sales-detail-grid">
          <div className="livestock-field sales-field-wide"><label htmlFor="task-title">Title</label><input id="task-title" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} aria-invalid={Boolean(errorFor('title'))} />{errorFor('title') && <span className="livestock-field-error" role="alert">{errorFor('title')}</span>}</div>
          <div className="livestock-field sales-field-wide"><label htmlFor="task-description">Description <span className="sales-optional">(optional)</span></label><textarea id="task-description" rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /></div>
          <div className="livestock-field"><label htmlFor="task-due">Due date <span className="sales-optional">(optional)</span></label><input id="task-due" type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} aria-invalid={Boolean(errorFor('dueOn'))} />{errorFor('dueOn') && <span className="livestock-field-error" role="alert">{errorFor('dueOn')}</span>}</div>
        </div>{saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}</section>
        <footer className="livestock-form-actions"><Link className="button button-secondary" to={pathPrefix}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : taskId ? 'Save changes' : 'Create task'}</button></footer>
      </form>}
    </WorkflowPage>
  )
}

export function SuppliersPage({ contactType = 'supplier' }: { contactType?: 'customer' | 'supplier' }) {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const isCustomer = contactType === 'customer'
  const noun = isCustomer ? 'customer' : 'supplier'
  const plural = `${noun}s`
  const includedRoles: CounterpartyRole[] = isCustomer ? ['customer', 'both'] : ['supplier', 'both']
  const [search, setSearch] = useState('')
  const rows = useMemo(() => data.counterparties.filter((entry) => includedRoles.includes(entry.role)
    && `${entry.name} ${entry.phone ?? ''} ${entry.email ?? ''}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)), [data.counterparties, includedRoles, search])
  return (
    <WorkflowPage demoMode={demoMode} title={isCustomer ? 'Customers' : 'Suppliers'} description={isCustomer ? 'Manage customers available to sales records.' : 'Manage suppliers and business contacts used by purchase and expense records.'} action={<Link className="button button-primary" to={`${pathPrefix}/new`}><Plus size={17} aria-hidden="true" /> Add {noun}</Link>}>
      <div className="workflow-tally" aria-live="polite"><strong>{rows.length}</strong><span>{plural}</span><Link className="livestock-secondary-link" to={demoMode ? `/dashboard-demo/${isCustomer ? 'sales' : 'purchases'}` : `/${isCustomer ? 'sales' : 'purchases'}`}>Go to {isCustomer ? 'sales' : 'purchases'}</Link></div>
      {status === 'loading' ? <WorkflowLoading label={plural} />
        : status === 'error' ? <WorkflowError title={`${isCustomer ? 'Customers' : 'Suppliers'} could not be loaded`} message={error ?? 'Try again.'} onRetry={refresh} />
          : data.counterparties.filter((entry) => includedRoles.includes(entry.role)).length === 0 ? <WorkflowEmpty title={`No ${plural} registered`} description={isCustomer ? 'Add a customer to select them on future sales.' : 'Add a supplier now, or keep using unregistered suppliers where the purchase workflow permits.'} action={<Link className="button button-primary" to={`${pathPrefix}/new`}>Add {noun}</Link>} />
            : <section className="livestock-records sales-records" aria-label={isCustomer ? 'Customers' : 'Suppliers'}>
              <div className="workflow-filter-row"><label className="livestock-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search {plural}</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${noun} name or contact`} /></label></div>
              {rows.length === 0 ? <WorkflowEmpty title={`No ${plural} match`} description="Try a different search." /> : <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">Registered {plural}</caption><thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Phone</th><th scope="col">Email</th><th scope="col">Address</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{rows.map((entry) => <tr key={entry.id}><td><strong>{entry.name}</strong></td><td>{entry.role === 'both' ? 'Supplier and customer' : isCustomer ? 'Customer' : 'Supplier'}</td><td>{entry.phone || '—'}</td><td>{entry.email || '—'}</td><td>{entry.address || '—'}</td><td><Link className="livestock-secondary-link" to={`${pathPrefix}/${entry.id}/edit`}>Edit</Link></td></tr>)}</tbody></table></div>}
            </section>}
    </WorkflowPage>
  )
}

export function SupplierFormPage({ contactType = 'supplier' }: { contactType?: 'customer' | 'supplier' }) {
  const { data, status, error, refresh, demoMode, pathPrefix, saveCounterparty } = useWorkflows()
  const navigate = useNavigate()
  const { supplierId } = useParams()
  const current = data.counterparties.find((entry) => entry.id === supplierId)
  const noun = contactType === 'customer' ? 'customer' : 'supplier'
  const allowedRoles: CounterpartyRole[] = contactType === 'customer' ? ['customer', 'both'] : ['supplier', 'both']
  const currentIsInSection = !current || allowedRoles.includes(current.role)
  const [role, setRole] = useState<CounterpartyRole>(current?.role === 'both' ? 'both' : contactType)
  const [name, setName] = useState(current?.name ?? '')
  const [phone, setPhone] = useState(current?.phone ?? '')
  const [email, setEmail] = useState(current?.email ?? '')
  const [address, setAddress] = useState(current?.address ?? '')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!current) return
    setRole(current.role === 'both' ? 'both' : contactType)
    setName(current.name)
    setPhone(current.phone ?? '')
    setEmail(current.email ?? '')
    setAddress(current.address ?? '')
  }, [current])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = counterpartySchema.safeParse({ role, name, phone, email, address })
    if (!parsed.success) { setIssues(parsed.error.issues); setShowErrorSummary(true); return }
    setIssues([])
    setShowErrorSummary(false)
    setSaveError(null)
    setSaving(true)
    try {
      await saveCounterparty({
        role: parsed.data.role,
        name: parsed.data.name,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        address: parsed.data.address || null,
      }, supplierId)
      navigate(pathPrefix)
    } catch (cause) { setSaveError(getWorkflowErrorMessage(cause)) } finally { setSaving(false) }
  }
  const errorFor = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'supplier-name', label: 'Name', message: errorFor('name') },
    { id: 'supplier-email', label: 'Email', message: errorFor('email') },
  ]
  return (
    <WorkflowPage demoMode={demoMode} title={`${supplierId ? 'Edit' : 'Add'} ${noun}`} description={contactType === 'customer' ? 'Customer contacts can be selected on sales records.' : 'Contact details can be shared with purchase and expense records.'}>
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to {noun}s</Link>
      {status === 'loading' ? <WorkflowLoading label={`${noun} details`} /> : status === 'error' ? <WorkflowError title={`${noun[0]?.toUpperCase()}${noun.slice(1)} details could not be loaded`} message={error ?? 'Try again.'} onRetry={refresh} /> : supplierId && (!current || !currentIsInSection) ? <WorkflowEmpty title={`${noun[0]?.toUpperCase()}${noun.slice(1)} not found`} description="This contact is not available in the current farm." /> : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={(event) => void submit(event)}>
        <WorkflowValidationSummary items={validationItems} title="Review these fields before saving." visible={showErrorSummary} />
        <section className="livestock-form-section"><header><h3>Supplier details</h3><p>Changing a role may be restricted when existing records depend on it.</p></header><div className="livestock-form-grid sales-detail-grid">
          <div className="livestock-field"><label htmlFor="supplier-name">Name</label><input id="supplier-name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errorFor('name'))} />{errorFor('name') && <span className="livestock-field-error" role="alert">{errorFor('name')}</span>}</div>
          <div className="livestock-field"><label htmlFor="supplier-role">Contact role</label><select id="supplier-role" value={role} onChange={(event) => setRole(event.target.value as CounterpartyRole)}>{allowedRoles.map((option) => <option value={option} key={option}>{option === 'both' ? 'Supplier and customer' : option[0]?.toUpperCase() + option.slice(1)}</option>)}</select></div>
          <div className="livestock-field"><label htmlFor="supplier-phone">Phone <span className="sales-optional">(optional)</span></label><input id="supplier-phone" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></div>
          <div className="livestock-field"><label htmlFor="supplier-email">Email <span className="sales-optional">(optional)</span></label><input id="supplier-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(errorFor('email'))} />{errorFor('email') && <span className="livestock-field-error" role="alert">{errorFor('email')}</span>}</div>
          <div className="livestock-field sales-field-wide"><label htmlFor="supplier-address">Address <span className="sales-optional">(optional)</span></label><textarea id="supplier-address" rows={3} value={address} onChange={(event) => setAddress(event.target.value)} /></div>
        </div>{saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}</section>
        <footer className="livestock-form-actions"><Link className="button button-secondary" to={pathPrefix}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : `Save ${noun}`}</button></footer>
      </form>}
    </WorkflowPage>
  )
}
