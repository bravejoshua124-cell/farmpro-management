import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, CircleAlert, PackageCheck, Plus, Search } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { getWorkflowErrorMessage, useWorkflows } from './WorkflowProvider'
import { fieldError, localDateToday, WorkflowEmpty, WorkflowError, WorkflowLoading, WorkflowPage, WorkflowValidationSummary } from './WorkflowShared'
import { productionSchema } from './workflowSchemas'
import { formatWorkflowDate, formatWorkflowQuantity, isWithinDateRange } from './workflowUtils'

const pageSize = 20

export function ProductionListPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sort, setSort] = useState<'recent' | 'oldest' | 'item'>('recent')
  const [page, setPage] = useState(1)
  const rows = useMemo(() => data.production.filter((record) => (
    `${record.itemName} ${record.sourceLabel} ${record.notes ?? ''}`.toLowerCase().includes(search.toLowerCase())
    && isWithinDateRange(record.recordedOn, dateFrom, dateTo)
  )).sort((a, b) => sort === 'oldest' ? a.recordedOn.localeCompare(b.recordedOn)
    : sort === 'item' ? a.itemName.localeCompare(b.itemName)
      : b.recordedOn.localeCompare(a.recordedOn)), [data.production, dateFrom, dateTo, search, sort])
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const visible = rows.slice((page - 1) * pageSize, page * pageSize)

  return (
    <WorkflowPage demoMode={demoMode} title="Production" description="Record farm output against its product item and source." action={
      <Link className="button button-primary" to={`${pathPrefix}/new`}><Plus size={17} aria-hidden="true" /> Record production</Link>
    }>
      <div className="workflow-tally" aria-live="polite"><strong>{rows.length}</strong><span>production records in view</span></div>
      {status === 'loading' ? <WorkflowLoading label="production records" />
        : status === 'error' ? <WorkflowError title="Production could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : data.production.length === 0 ? <WorkflowEmpty title="No production recorded yet" description="Record output to link it to an active product item and the animal or batch that produced it." action={<Link className="button button-primary" to={`${pathPrefix}/new`}>Record production</Link>} />
            : (
              <section className="livestock-records sales-records" aria-label="Production register">
                <div className="workflow-filter-row">
                  <label className="livestock-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search production</span><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search product, source, or notes" /></label>
                  <label className="sales-date-filter"><span>From</span><input aria-label="Production from date" type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} /></label>
                  <label className="sales-date-filter"><span>To</span><input aria-label="Production to date" type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} /></label>
                  <label><span className="sr-only">Sort production</span><select aria-label="Sort production" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="recent">Newest date</option><option value="oldest">Oldest date</option><option value="item">Product A–Z</option></select></label>
                </div>
                {rows.length === 0 ? <WorkflowEmpty title="No records match those filters" description="Change the search or date range to see more production records." /> : (
                  <>
                    <div className="sales-table-wrap livestock-table-wrap">
                      <table className="sales-table livestock-table"><caption className="sr-only">Production records by item and source</caption>
                        <thead><tr><th scope="col">Recorded</th><th scope="col">Product</th><th scope="col">Quantity</th><th scope="col">Source</th><th scope="col">Notes</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                        <tbody>{visible.map((row) => <tr key={row.id}><td>{formatWorkflowDate(row.recordedOn)}</td><td><Link className="sales-record-link" to={`${pathPrefix}/${row.id}`}><strong>{row.itemName}</strong></Link></td><td className="sales-amount">{formatWorkflowQuantity(row.quantity)} {row.unit}</td><td>{row.sourceLabel}</td><td>{row.notes || '—'}</td><td><Link className="livestock-secondary-link" to={`${pathPrefix}/${row.id}`}>View</Link></td></tr>)}</tbody>
                      </table>
                    </div>
                    <ul className="sales-mobile-list" aria-label="Production records">{visible.map((row) => <li key={row.id}><Link className="sales-mobile-record" to={`${pathPrefix}/${row.id}`}><span className="sales-mobile-title"><strong>{row.itemName}</strong><span>{formatWorkflowDate(row.recordedOn)}</span></span><span>{formatWorkflowQuantity(row.quantity)} {row.unit} · {row.sourceLabel}</span>{row.notes && <span>{row.notes}</span>}</Link></li>)}</ul>
                    {pageCount > 1 && <nav className="livestock-pagination" aria-label="Production pages"><span>Page {page} of {pageCount}</span><div><button className="button button-secondary" type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><button className="button button-secondary" type="button" disabled={page === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></nav>}
                  </>
                )}
              </section>
            )}
    </WorkflowPage>
  )
}

export function ProductionFormPage() {
  const { data, status, error, refresh, demoMode, pathPrefix, saveProduction } = useWorkflows()
  const { farm } = useFarm()
  const navigate = useNavigate()
  const [itemId, setItemId] = useState('')
  const [source, setSource] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [recordedOn, setRecordedOn] = useState(localDateToday())
  const [notes, setNotes] = useState('')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const request = useRef<{ signature: string; id: string } | null>(null)
  const products = data.items.filter((item) => item.category === 'product' && item.isActive)
  const sourceOptions = [
    ...data.animals.map((animal) => ({ id: `animal:${animal.id}`, label: `${animal.label} · ${animal.species}` })),
    ...data.batches.map((batch) => ({ id: `batch:${batch.id}`, label: batch.label })),
  ]

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    const [sourceType, sourceId] = source.split(':')
    const result = productionSchema.safeParse({
      itemId,
      quantity,
      recordedOn,
      animalId: sourceType === 'animal' ? sourceId : '',
      batchId: sourceType === 'batch' ? sourceId : '',
      notes,
    })
    if (!result.success) {
      setIssues(result.error.issues)
      setShowErrorSummary(true)
      return
    }
    setIssues([])
    setShowErrorSummary(false)
    const input = {
      itemId: result.data.itemId,
      quantity: result.data.quantity,
      recordedOn: result.data.recordedOn,
      animalId: result.data.animalId || null,
      batchId: result.data.batchId || null,
      notes: result.data.notes || null,
    }
    const signature = JSON.stringify(input)
    if (!request.current || request.current.signature !== signature) {
      request.current = { signature, id: window.crypto.randomUUID() }
    }
    setSaving(true)
    try {
      const id = await saveProduction(input, request.current.id)
      navigate(`${pathPrefix}/${id}`, { replace: true })
    } catch (cause) {
      setSaveError(getWorkflowErrorMessage(cause))
    } finally {
      setSaving(false)
    }
  }
  const fieldIssues = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'production-item', label: 'Product item', message: fieldIssues('itemId') },
    { id: 'production-source', label: 'Animal or batch', message: fieldIssues('animalId') },
    { id: 'production-quantity', label: 'Quantity', message: fieldIssues('quantity') },
    { id: 'production-date', label: 'Recorded date', message: fieldIssues('recordedOn') },
  ]

  return (
    <WorkflowPage demoMode={demoMode} title="Record production" description="Production adds output to product inventory through the database workflow.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to production</Link>
      {status === 'loading' ? <WorkflowLoading label="production options" />
        : status === 'error' ? <WorkflowError title="Production options could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={submit}>
        <WorkflowValidationSummary items={validationItems} title="Review these fields before recording." visible={showErrorSummary} />
        <section className="livestock-form-section">
          <header><h3>Production record</h3><p>Choose an active product item and exactly one farm source.</p></header>
          <div className="livestock-form-grid sales-detail-grid">
            <div className="livestock-field"><label htmlFor="production-item">Product item</label><select id="production-item" value={itemId} onChange={(event) => setItemId(event.target.value)} aria-invalid={Boolean(fieldIssues('itemId'))}><option value="">Choose a product</option>{products.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.unit}</option>)}</select>{fieldIssues('itemId') && <span className="livestock-field-error" role="alert">{fieldIssues('itemId')}</span>}</div>
            <div className="livestock-field"><label htmlFor="production-source">Animal or batch</label><select id="production-source" value={source} onChange={(event) => setSource(event.target.value)} aria-invalid={Boolean(fieldIssues('animalId'))}><option value="">Choose a source</option>{sourceOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select>{fieldIssues('animalId') && <span className="livestock-field-error" role="alert">{fieldIssues('animalId')}</span>}</div>
            <div className="livestock-field"><label htmlFor="production-quantity">Quantity ({products.find((item) => item.id === itemId)?.unit ?? 'unit'})</label><input id="production-quantity" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} aria-invalid={Boolean(fieldIssues('quantity'))} />{fieldIssues('quantity') && <span className="livestock-field-error" role="alert">{fieldIssues('quantity')}</span>}</div>
            <div className="livestock-field"><label htmlFor="production-date">Recorded date</label><input id="production-date" type="date" value={recordedOn} onChange={(event) => setRecordedOn(event.target.value)} aria-invalid={Boolean(fieldIssues('recordedOn'))} />{fieldIssues('recordedOn') && <span className="livestock-field-error" role="alert">{fieldIssues('recordedOn')}</span>}</div>
            <div className="livestock-field sales-field-wide"><label htmlFor="production-notes">Notes <span className="sales-optional">(optional)</span></label><textarea id="production-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
          </div>
          {saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}
        </section>
        <footer className="livestock-form-actions"><Link className="button button-secondary" to={pathPrefix}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving || products.length === 0 || sourceOptions.length === 0}>{saving ? 'Recording…' : 'Record production'}</button></footer>
        {products.length === 0 && <p className="sales-source-note"><CircleAlert size={17} aria-hidden="true" />Add an active product in Inventory before recording output.</p>}
        <small className="workflow-source-note">Farm currency: {farm?.currencyCode ?? '—'}</small>
          </form>}
    </WorkflowPage>
  )
}

export function ProductionDetailsPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const { productionId } = useParams()
  const record = data.production.find((entry) => entry.id === productionId)
  return (
    <WorkflowPage demoMode={demoMode} title={record?.itemName ?? 'Production record'} description="Production records are immutable after posting.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to production</Link>
      {status === 'loading' ? <WorkflowLoading label="production record" />
        : status === 'error' ? <WorkflowError title="Production record could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : !record ? <WorkflowEmpty title="Production record not found" description="This record is not available in the current farm." />
            : <section className="sales-profile-grid">
              <article className="content-card sales-profile-card"><header><div><h3>Output</h3><p>{formatWorkflowDate(record.recordedOn)}</p></div><PackageCheck size={19} aria-hidden="true" /></header><dl className="workflow-facts"><div><dt>Product</dt><dd>{record.itemName}</dd></div><div><dt>Quantity</dt><dd>{formatWorkflowQuantity(record.quantity)} {record.unit}</dd></div><div><dt>Source</dt><dd>{record.sourceLabel}</dd></div><div><dt>Notes</dt><dd>{record.notes || '—'}</dd></div></dl></article>
              <article className="content-card sales-profile-card"><h3>Inventory link</h3><p>Recorded output was added to inventory through the production workflow.</p><Link className="button button-secondary" to={demoMode ? '/dashboard-demo/inventory' : '/inventory'}>View inventory</Link></article>
            </section>}
    </WorkflowPage>
  )
}
