import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, Search } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { paymentMethods } from '../../shared/paymentMethods'
import { getWorkflowErrorMessage, useWorkflows } from './WorkflowProvider'
import { fieldError, localDateToday, WorkflowEmpty, WorkflowError, WorkflowLoading, WorkflowPage, WorkflowValidationSummary } from './WorkflowShared'
import { expensePaymentSchema, expenseSchema } from './workflowSchemas'
import { expenseCategoryLabels, formatWorkflowDate, formatWorkflowMoney, isWithinDateRange } from './workflowUtils'

export function FinancePage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const { farm } = useFarm()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sort, setSort] = useState<'recent' | 'oldest'>('recent')
  const rows = useMemo(() => data.expenses.filter((expense) => (
    `${expense.description} ${expense.supplierName ?? ''}`.toLowerCase().includes(search.toLowerCase())
    && (!category || expense.category === category)
    && (!paymentStatus || (paymentStatus === 'outstanding' ? BigInt(expense.balanceAmount) > 0n : BigInt(expense.balanceAmount) === 0n))
    && isWithinDateRange(expense.spentOn, dateFrom, dateTo)
  )).sort((a, b) => sort === 'recent' ? b.spentOn.localeCompare(a.spentOn) : a.spentOn.localeCompare(b.spentOn)), [category, data.expenses, dateFrom, dateTo, paymentStatus, search, sort])
  const currency = farm?.currencyCode ?? '—'
  return (
    <WorkflowPage demoMode={demoMode} title="Expenses & finance" description="Review expenses by document date, with recorded payments and authoritative balances." action={<Link className="button button-primary" to={`${pathPrefix}/new`}><Plus size={17} aria-hidden="true" /> Record expense</Link>}>
      <div className="workflow-tally" aria-live="polite"><strong>{rows.length}</strong><span>expenses in view</span><Link className="livestock-secondary-link" to={`${pathPrefix}/payments`}>Payment history</Link></div>
      {status === 'loading' ? <WorkflowLoading label="expenses" />
        : status === 'error' ? <WorkflowError title="Finance data could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : data.expenses.length === 0 ? <WorkflowEmpty title="No expenses recorded" description="Record an expense with its document date. Payments are recorded separately and linked to the expense." action={<Link className="button button-primary" to={`${pathPrefix}/new`}>Record expense</Link>} />
            : <section className="livestock-records sales-records" aria-label="Expense register">
              <div className="workflow-filter-row"><label className="livestock-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search expenses</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search expense or supplier" /></label>
                <label><span className="sr-only">Filter expense category</span><select aria-label="Filter expense category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{Object.entries(expenseCategoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                <label><span className="sr-only">Filter payment status</span><select aria-label="Filter payment status" value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}><option value="">All payment states</option><option value="outstanding">Outstanding</option><option value="paid">Paid</option></select></label>
                <label className="sales-date-filter"><span>From</span><input aria-label="Expenses from date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
                <label className="sales-date-filter"><span>To</span><input aria-label="Expenses to date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
                <label><span className="sr-only">Sort expenses</span><select aria-label="Sort expenses" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="recent">Newest date</option><option value="oldest">Oldest date</option></select></label>
              </div>
              {rows.length === 0 ? <WorkflowEmpty title="No expenses match those filters" description="Adjust the search, category, payment status, or dates." /> : <>
                <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">Expenses and payment balances</caption><thead><tr><th scope="col">Spent on</th><th scope="col">Category</th><th scope="col">Description</th><th scope="col">Supplier</th><th scope="col">Amount</th><th scope="col">Outstanding</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{rows.map((expense) => <tr key={expense.id}><td>{formatWorkflowDate(expense.spentOn)}</td><td>{expenseCategoryLabels[expense.category]}</td><td><Link className="sales-record-link" to={`${pathPrefix}/${expense.id}`}><strong>{expense.description}</strong></Link></td><td>{expense.supplierName ?? '—'}</td><td className="sales-amount">{formatWorkflowMoney(expense.amount, currency)}</td><td className="sales-amount">{formatWorkflowMoney(expense.balanceAmount, currency)}</td><td><span className={`sales-status ${BigInt(expense.balanceAmount) === 0n ? 'sales-status-paid' : 'sales-status-pending'}`}>{BigInt(expense.balanceAmount) === 0n ? 'Paid' : 'Outstanding'}</span></td><td><Link className="livestock-secondary-link" to={`${pathPrefix}/${expense.id}`}>View</Link></td></tr>)}</tbody></table></div>
                <ul className="sales-mobile-list" aria-label="Expenses">{rows.map((expense) => <li key={expense.id}><Link className="sales-mobile-record" to={`${pathPrefix}/${expense.id}`}><span className="sales-mobile-title"><strong>{expense.description}</strong><span>{formatWorkflowDate(expense.spentOn)}</span></span><span>{expenseCategoryLabels[expense.category]} · {expense.supplierName ?? 'No supplier'}</span><span>{formatWorkflowMoney(expense.amount, currency)} · Outstanding {formatWorkflowMoney(expense.balanceAmount, currency)}</span></Link></li>)}</ul>
              </>}
            </section>}
    </WorkflowPage>
  )
}

export function ExpenseFormPage() {
  const { data, status, demoMode, pathPrefix, saveExpense } = useWorkflows()
  const { farm } = useFarm()
  const navigate = useNavigate()
  const [supplierId, setSupplierId] = useState('')
  const [category, setCategory] = useState<'labor' | 'utilities' | 'veterinary' | 'transport' | 'maintenance' | 'other'>('other')
  const [amount, setAmount] = useState('')
  const [spentOn, setSpentOn] = useState(localDateToday())
  const [description, setDescription] = useState('')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const request = useRef<{ signature: string; id: string } | null>(null)
  const suppliers = data.counterparties.filter((entry) => entry.role === 'supplier' || entry.role === 'both')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = expenseSchema.safeParse({ supplierId, category, amount, spentOn, description })
    if (!parsed.success) { setIssues(parsed.error.issues); setShowErrorSummary(true); return }
    setIssues([])
    setShowErrorSummary(false)
    setSaveError(null)
    const input = {
      supplierId: parsed.data.supplierId || null,
      category: parsed.data.category,
      amount: parsed.data.amount,
      spentOn: parsed.data.spentOn,
      description: parsed.data.description,
    }
    const signature = JSON.stringify(input)
    if (!request.current || request.current.signature !== signature) request.current = { signature, id: window.crypto.randomUUID() }
    setSaving(true)
    try { const id = await saveExpense(input, request.current.id); navigate(`${pathPrefix}/${id}`, { replace: true }) }
    catch (cause) { setSaveError(getWorkflowErrorMessage(cause)) } finally { setSaving(false) }
  }
  const errorFor = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'expense-date', label: 'Document date', message: errorFor('spentOn') },
    { id: 'expense-amount', label: 'Amount', message: errorFor('amount') },
    { id: 'expense-description', label: 'Description', message: errorFor('description') },
  ]
  return (
    <WorkflowPage demoMode={demoMode} title="Record expense" description="Expense documents are immutable. Record payments separately to preserve their payment dates and history.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to finance</Link>
      {status === 'loading' ? <WorkflowLoading label="suppliers" /> : status === 'error' ? <WorkflowError title="Finance data could not be loaded" message="Refresh the page before recording an expense." /> : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={(event) => void submit(event)}>
        <WorkflowValidationSummary items={validationItems} title="Review these fields before recording." visible={showErrorSummary} />
        <section className="livestock-form-section"><header><h3>Expense details</h3></header><div className="livestock-form-grid sales-detail-grid">
          <div className="livestock-field"><label htmlFor="expense-category">Category</label><select id="expense-category" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>{Object.entries(expenseCategoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
          <div className="livestock-field"><label htmlFor="expense-date">Document date</label><input id="expense-date" type="date" value={spentOn} onChange={(event) => setSpentOn(event.target.value)} aria-invalid={Boolean(errorFor('spentOn'))} />{errorFor('spentOn') && <span className="livestock-field-error" role="alert">{errorFor('spentOn')}</span>}</div>
          <div className="livestock-field"><label htmlFor="expense-amount">Amount ({farm?.currencyCode ?? 'currency'})</label><input id="expense-amount" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} aria-invalid={Boolean(errorFor('amount'))} />{errorFor('amount') && <span className="livestock-field-error" role="alert">{errorFor('amount')}</span>}</div>
          <div className="livestock-field"><label htmlFor="expense-supplier">Supplier <span className="sales-optional">(optional)</span></label><select id="expense-supplier" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">No supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div>
          <div className="livestock-field sales-field-wide"><label htmlFor="expense-description">Description</label><textarea id="expense-description" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} aria-invalid={Boolean(errorFor('description'))} />{errorFor('description') && <span className="livestock-field-error" role="alert">{errorFor('description')}</span>}</div>
        </div>{saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}</section>
        <footer className="livestock-form-actions"><Link className="button button-secondary" to={pathPrefix}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Recording…' : 'Record expense'}</button></footer>
      </form>}
    </WorkflowPage>
  )
}

export function ExpenseDetailsPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const { farm } = useFarm()
  const { expenseId } = useParams()
  const expense = data.expenses.find((entry) => entry.id === expenseId)
  const payments = data.expensePayments.filter((entry) => entry.expenseId === expenseId).sort((a, b) => b.paidOn.localeCompare(a.paidOn))
  const currency = farm?.currencyCode ?? '—'
  return (
    <WorkflowPage demoMode={demoMode} title={expense?.description ?? 'Expense'} description="Expense documents are immutable; use linked payments for corrections or settlement.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to finance</Link>
      {status === 'loading' ? <WorkflowLoading label="expense details" />
        : status === 'error' ? <WorkflowError title="Expense could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : !expense ? <WorkflowEmpty title="Expense not found" description="This expense is not available in the current farm." />
            : <>
              <section className="sales-profile-grid"><article className="content-card sales-profile-card"><header><div><h3>{expenseCategoryLabels[expense.category]}</h3><p>Document date · {formatWorkflowDate(expense.spentOn)}</p></div><span className={`sales-status ${BigInt(expense.balanceAmount) === 0n ? 'sales-status-paid' : 'sales-status-pending'}`}>{BigInt(expense.balanceAmount) === 0n ? 'Paid' : 'Outstanding'}</span></header><dl className="workflow-facts"><div><dt>Amount</dt><dd>{formatWorkflowMoney(expense.amount, currency)}</dd></div><div><dt>Paid</dt><dd>{formatWorkflowMoney(expense.paidAmount, currency)}</dd></div><div><dt>Outstanding</dt><dd>{formatWorkflowMoney(expense.balanceAmount, currency)}</dd></div><div><dt>Supplier</dt><dd>{expense.supplierName ?? 'Not recorded'}</dd></div><div><dt>Description</dt><dd>{expense.description}</dd></div></dl>{BigInt(expense.balanceAmount) > 0n && <Link className="button button-primary" to={`${pathPrefix}/${expense.id}/payment`}>Record payment</Link>}</article></section>
              <section className="workflow-history"><h3>Payment history</h3>{payments.length === 0 ? <WorkflowEmpty title="No payments recorded" description="Payment dates and amounts will appear here after a payment is recorded." /> : <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">Payments on this expense</caption><thead><tr><th scope="col">Payment date</th><th scope="col">Amount</th><th scope="col">Method</th><th scope="col">Reference</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{formatWorkflowDate(payment.paidOn)}</td><td className="sales-amount">{formatWorkflowMoney(payment.amount, currency)}</td><td>{payment.method?.replace('_', ' ') ?? '—'}</td><td>{payment.reference ?? '—'}</td></tr>)}</tbody></table></div>}</section>
            </>}
    </WorkflowPage>
  )
}

export function ExpensePaymentPage() {
  const { data, status, error, refresh, demoMode, pathPrefix, recordExpensePayment } = useWorkflows()
  const { farm } = useFarm()
  const navigate = useNavigate()
  const { expenseId } = useParams()
  const expense = data.expenses.find((entry) => entry.id === expenseId)
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState(localDateToday())
  const [method, setMethod] = useState<'' | (typeof paymentMethods)[number]>('')
  const [reference, setReference] = useState('')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const request = useRef<{ signature: string; id: string } | null>(null)
  const currency = farm?.currencyCode ?? '—'
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!expense) return
    const parsed = expensePaymentSchema.safeParse({ amount, paidOn, method, reference })
    if (!parsed.success) { setIssues(parsed.error.issues); setShowErrorSummary(true); return }
    if (BigInt(parsed.data.amount) > BigInt(expense.balanceAmount)) {
      setIssues([{ path: ['amount'], message: 'Payment exceeds the current outstanding balance. Refresh this page and enter an amount up to the displayed balance.' }])
      setShowErrorSummary(true)
      return
    }
    setIssues([])
    setShowErrorSummary(false)
    setSaveError(null)
    const input = { amount: parsed.data.amount, paidOn: parsed.data.paidOn, method: parsed.data.method, reference: parsed.data.reference || null }
    const signature = JSON.stringify(input)
    if (!request.current || request.current.signature !== signature) request.current = { signature, id: window.crypto.randomUUID() }
    setSaving(true)
    try { await recordExpensePayment(expense.id, input, request.current.id); navigate(`${pathPrefix}/${expense.id}`, { replace: true }) }
    catch (cause) { setSaveError(getWorkflowErrorMessage(cause)) } finally { setSaving(false) }
  }
  const errorFor = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'payment-amount', label: 'Amount', message: errorFor('amount') },
    { id: 'payment-date', label: 'Payment date', message: errorFor('paidOn') },
  ]
  return (
    <WorkflowPage demoMode={demoMode} title="Record expense payment" description="Payment date is separate from the expense document date.">
      <Link className="livestock-back-link" to={expense ? `${pathPrefix}/${expense.id}` : pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to expense</Link>
      {status === 'loading' ? <WorkflowLoading label="expense balance" />
        : status === 'error' ? <WorkflowError title="Expense balance could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : !expense ? <WorkflowEmpty title="Expense not found" description="This expense is not available in the current farm." />
            : BigInt(expense.balanceAmount) === 0n ? <WorkflowEmpty title="Expense is fully paid" description="There is no outstanding amount to pay." action={<Link className="button button-secondary" to={`${pathPrefix}/${expense.id}`}>Return to expense</Link>} />
              : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={(event) => void submit(event)}>
              <WorkflowValidationSummary items={validationItems} title="Review these fields before recording." visible={showErrorSummary} />
                <section className="livestock-form-section"><header><h3>Payment details</h3><p>Outstanding balance: <strong>{formatWorkflowMoney(expense.balanceAmount, currency)}</strong></p></header><div className="livestock-form-grid sales-detail-grid">
                  <div className="livestock-field"><label htmlFor="payment-amount">Amount ({currency})</label><input id="payment-amount" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} aria-invalid={Boolean(errorFor('amount'))} />{errorFor('amount') && <span className="livestock-field-error" role="alert">{errorFor('amount')}</span>}</div>
                  <div className="livestock-field"><label htmlFor="payment-date">Payment date</label><input id="payment-date" type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} aria-invalid={Boolean(errorFor('paidOn'))} />{errorFor('paidOn') && <span className="livestock-field-error" role="alert">{errorFor('paidOn')}</span>}</div>
                  <div className="livestock-field"><label htmlFor="payment-method">Method <span className="sales-optional">(optional)</span></label><select id="payment-method" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}><option value="">Not specified</option>{paymentMethods.map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</select></div>
                  <div className="livestock-field"><label htmlFor="payment-reference">Reference <span className="sales-optional">(optional)</span></label><input id="payment-reference" value={reference} onChange={(event) => setReference(event.target.value)} /></div>
                </div>{saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}</section>
                <footer className="livestock-form-actions"><Link className="button button-secondary" to={`${pathPrefix}/${expense.id}`}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Recording…' : 'Record payment'}</button></footer>
              </form>}
    </WorkflowPage>
  )
}

export function ExpensePaymentsPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const { farm } = useFarm()
  const expenseById = new Map(data.expenses.map((expense) => [expense.id, expense]))
  const payments = data.expensePayments.slice().sort((a, b) => b.paidOn.localeCompare(a.paidOn))
  return (
    <WorkflowPage demoMode={demoMode} title="Expense payment history" description="Payments use the existing payment ledger; each payment date is independent of its expense date.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to finance</Link>
      {status === 'loading' ? <WorkflowLoading label="payment history" />
        : status === 'error' ? <WorkflowError title="Payment history could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : payments.length === 0 ? <WorkflowEmpty title="No expense payments recorded" description="Recorded payments will appear in this history." />
            : <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">Expense payment history</caption><thead><tr><th scope="col">Paid on</th><th scope="col">Expense</th><th scope="col">Amount</th><th scope="col">Method</th><th scope="col">Reference</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{formatWorkflowDate(payment.paidOn)}</td><td>{expenseById.has(payment.expenseId) ? <Link className="sales-record-link" to={`${pathPrefix}/${payment.expenseId}`}>{expenseById.get(payment.expenseId)?.description}</Link> : 'Expense'}</td><td className="sales-amount">{formatWorkflowMoney(payment.amount, farm?.currencyCode ?? '—')}</td><td>{payment.method?.replace('_', ' ') ?? '—'}</td><td>{payment.reference ?? '—'}</td></tr>)}</tbody></table></div>}
    </WorkflowPage>
  )
}
