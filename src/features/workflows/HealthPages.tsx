import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, HeartPulse, Plus, Search } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getWorkflowErrorMessage, useWorkflows } from './WorkflowProvider'
import { fieldError, localDateToday, WorkflowEmpty, WorkflowError, WorkflowLoading, WorkflowPage, WorkflowValidationSummary } from './WorkflowShared'
import { healthEventSchema } from './workflowSchemas'
import { formatWorkflowDate, formatWorkflowQuantity, isWithinDateRange } from './workflowUtils'

const eventLabels = { checkup: 'Checkup', illness: 'Illness', treatment: 'Treatment', vaccination: 'Vaccination', death: 'Death' } as const
const medicineEventTypes = ['treatment', 'vaccination']

export function HealthListPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const [search, setSearch] = useState('')
  const [eventType, setEventType] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const rows = useMemo(() => data.health.filter((record) => (
    `${record.targetLabel} ${record.description} ${record.medicineName ?? ''}`.toLowerCase().includes(search.toLowerCase())
    && (!eventType || record.eventType === eventType)
    && isWithinDateRange(record.recordedOn, dateFrom, dateTo)
  )).sort((a, b) => b.recordedOn.localeCompare(a.recordedOn)), [data.health, dateFrom, dateTo, eventType, search])

  return (
    <WorkflowPage demoMode={demoMode} title="Health" description="Review animal and flock health events, treatments, and vaccinations." action={
      <Link className="button button-primary" to={`${pathPrefix}/new`}><Plus size={17} aria-hidden="true" /> Record health event</Link>
    }>
      <div className="workflow-tally" aria-live="polite"><strong>{rows.length}</strong><span>health events in view</span></div>
      {status === 'loading' ? <WorkflowLoading label="health records" />
        : status === 'error' ? <WorkflowError title="Health records could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : data.health.length === 0 ? <WorkflowEmpty title="No health events yet" description="Keep treatments and vaccinations linked to the animal or flock they concern." action={<Link className="button button-primary" to={`${pathPrefix}/new`}>Record health event</Link>} />
            : <section className="livestock-records sales-records" aria-label="Health history">
              <div className="workflow-filter-row">
                <label className="livestock-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search health history</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search animal, flock, medicine" /></label>
                <label><span className="sr-only">Filter health event type</span><select aria-label="Filter health event type" value={eventType} onChange={(event) => setEventType(event.target.value)}><option value="">All event types</option>{Object.entries(eventLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className="sales-date-filter"><span>From</span><input aria-label="Health events from date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
                <label className="sales-date-filter"><span>To</span><input aria-label="Health events to date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
              </div>
              {rows.length === 0 ? <WorkflowEmpty title="No events match those filters" description="Adjust the search, event type, or dates to view more history." /> : <>
                <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">Animal and poultry health events</caption>
                  <thead><tr><th scope="col">Date</th><th scope="col">Animal or flock</th><th scope="col">Event</th><th scope="col">Description</th><th scope="col">Medicine</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>{rows.map((row) => <tr key={row.id}><td>{formatWorkflowDate(row.recordedOn)}</td><td>{row.targetLabel}</td><td><span className={`sales-status sales-status-${row.eventType === 'death' ? 'cancelled' : row.eventType === 'treatment' || row.eventType === 'vaccination' ? 'paid' : 'pending'}`}>{eventLabels[row.eventType]}</span></td><td>{row.description}</td><td>{row.medicineName ? `${row.medicineName}${row.quantity ? ` · ${formatWorkflowQuantity(row.quantity)} ${row.medicineUnit ?? ''}` : ''}` : '—'}</td><td><Link className="livestock-secondary-link" to={`${pathPrefix}/${row.id}`}>View</Link></td></tr>)}</tbody>
                </table></div>
                <ul className="sales-mobile-list" aria-label="Health events">{rows.map((row) => <li key={row.id}><Link className="sales-mobile-record" to={`${pathPrefix}/${row.id}`}><span className="sales-mobile-title"><strong>{row.targetLabel}</strong><span>{formatWorkflowDate(row.recordedOn)}</span></span><span>{eventLabels[row.eventType]} · {row.description}</span>{row.medicineName && <span>{row.medicineName}{row.quantity ? ` · ${formatWorkflowQuantity(row.quantity)} ${row.medicineUnit ?? ''}` : ''}</span>}</Link></li>)}</ul>
              </>}
            </section>}
    </WorkflowPage>
  )
}

export function HealthFormPage() {
  const { data, status, error, refresh, demoMode, pathPrefix, saveHealthEvent } = useWorkflows()
  const navigate = useNavigate()
  const [targetValue, setTargetValue] = useState('')
  const [eventType, setEventType] = useState<'checkup' | 'illness' | 'treatment' | 'vaccination' | 'death'>('treatment')
  const [recordedOn, setRecordedOn] = useState(localDateToday())
  const [description, setDescription] = useState('')
  const [medicineItemId, setMedicineItemId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [notes, setNotes] = useState('')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const request = useRef<{ signature: string; id: string } | null>(null)
  const medicineItems = data.items.filter((item) => item.category === 'medicine' && item.isActive)
  const targets = [
    ...data.animals.filter((animal) => eventType !== 'death' || animal.status === 'active').map((animal) => ({ value: `animal:${animal.id}`, label: `${animal.label} · ${animal.species}` })),
    ...(eventType === 'death' ? [] : data.batches.map((batch) => ({ value: `batch:${batch.id}`, label: `${batch.label} · ${batch.species}` }))),
  ]
  const selectedMedicine = medicineItems.find((item) => item.id === medicineItemId)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    const [targetType, targetId] = targetValue.split(':')
    const result = healthEventSchema.safeParse({
      animalId: targetType === 'animal' ? targetId : '',
      batchId: targetType === 'batch' ? targetId : '',
      eventType,
      recordedOn,
      description,
      medicineItemId: medicineEventTypes.includes(eventType) ? medicineItemId : '',
      quantity: medicineEventTypes.includes(eventType) ? quantity : '',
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
      animalId: result.data.animalId || null,
      batchId: result.data.batchId || null,
      eventType: result.data.eventType,
      recordedOn: result.data.recordedOn,
      description: result.data.description,
      medicineItemId: result.data.medicineItemId || null,
      quantity: result.data.quantity || null,
      notes: result.data.notes || null,
    }
    const signature = JSON.stringify(input)
    if (!request.current || request.current.signature !== signature) request.current = { signature, id: window.crypto.randomUUID() }
    setSaving(true)
    try {
      const id = await saveHealthEvent(input, request.current.id)
      navigate(`${pathPrefix}/${id}`, { replace: true })
    } catch (cause) {
      setSaveError(getWorkflowErrorMessage(cause))
    } finally {
      setSaving(false)
    }
  }
  const fieldIssues = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'health-target', label: 'Animal or flock', message: fieldIssues('animalId') },
    { id: 'health-date', label: 'Recorded date', message: fieldIssues('recordedOn') },
    { id: 'health-description', label: 'Description', message: fieldIssues('description') },
    { id: 'health-medicine', label: 'Medicine', message: fieldIssues('medicineItemId') },
    { id: 'health-quantity', label: 'Administered quantity', message: fieldIssues('quantity') },
  ]

  return (
    <WorkflowPage demoMode={demoMode} title="Record health event" description="Treatment and vaccination medicine use is recorded atomically with the health event.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to health</Link>
      {status === 'loading' ? <WorkflowLoading label="health record options" />
        : status === 'error' ? <WorkflowError title="Health record options could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={submit}>
        <WorkflowValidationSummary items={validationItems} title="Review these fields before recording." visible={showErrorSummary} />
        <section className="livestock-form-section"><header><h3>Health record</h3><p>Medicine use is never recorded through general inventory consumption.</p></header>
          <div className="livestock-form-grid sales-detail-grid">
            <div className="livestock-field"><label htmlFor="health-target">Animal or flock</label><select id="health-target" value={targetValue} onChange={(event) => setTargetValue(event.target.value)} aria-invalid={Boolean(fieldIssues('animalId'))}><option value="">Choose an animal or flock</option>{targets.map((target) => <option key={target.value} value={target.value}>{target.label}</option>)}</select>{fieldIssues('animalId') && <span className="livestock-field-error" role="alert">{fieldIssues('animalId')}</span>}</div>
            <div className="livestock-field"><label htmlFor="health-event-type">Event type</label><select id="health-event-type" value={eventType} onChange={(event) => { const next = event.target.value as typeof eventType; setEventType(next); if (!medicineEventTypes.includes(next)) { setMedicineItemId(''); setQuantity('') } }}><option value="checkup">Checkup</option><option value="illness">Illness</option><option value="treatment">Treatment</option><option value="vaccination">Vaccination</option><option value="death">Death</option></select></div>
            <div className="livestock-field"><label htmlFor="health-date">Recorded date</label><input id="health-date" type="date" value={recordedOn} onChange={(event) => setRecordedOn(event.target.value)} aria-invalid={Boolean(fieldIssues('recordedOn'))} />{fieldIssues('recordedOn') && <span className="livestock-field-error" role="alert">{fieldIssues('recordedOn')}</span>}</div>
            <div className="livestock-field sales-field-wide"><label htmlFor="health-description">Description</label><textarea id="health-description" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} aria-invalid={Boolean(fieldIssues('description'))} />{fieldIssues('description') && <span className="livestock-field-error" role="alert">{fieldIssues('description')}</span>}</div>
            {medicineEventTypes.includes(eventType) && <>
              <div className="livestock-field"><label htmlFor="health-medicine">Medicine <span className="sales-optional">(optional)</span></label><select id="health-medicine" value={medicineItemId} onChange={(event) => setMedicineItemId(event.target.value)} aria-invalid={Boolean(fieldIssues('medicineItemId'))}><option value="">No medicine used</option>{medicineItems.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatWorkflowQuantity(String(item.quantityOnHand))} {item.unit} available</option>)}</select>{fieldIssues('medicineItemId') && <span className="livestock-field-error" role="alert">{fieldIssues('medicineItemId')}</span>}</div>
              <div className="livestock-field"><label htmlFor="health-quantity">Administered quantity{selectedMedicine ? ` (${selectedMedicine.unit})` : ''}</label><input id="health-quantity" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} aria-invalid={Boolean(fieldIssues('quantity'))} disabled={!medicineItemId} />{fieldIssues('quantity') && <span className="livestock-field-error" role="alert">{fieldIssues('quantity')}</span>}{selectedMedicine && <small>Available stock: {formatWorkflowQuantity(String(selectedMedicine.quantityOnHand))} {selectedMedicine.unit}</small>}</div>
            </>}
            <div className="livestock-field sales-field-wide"><label htmlFor="health-notes">Notes <span className="sales-optional">(optional)</span></label><textarea id="health-notes" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
          </div>
          {saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}
        </section>
        <footer className="livestock-form-actions"><Link className="button button-secondary" to={pathPrefix}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Record health event'}</button></footer>
          </form>}
    </WorkflowPage>
  )
}

export function HealthDetailsPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const { healthId } = useParams()
  const record = data.health.find((entry) => entry.id === healthId)
  return (
    <WorkflowPage demoMode={demoMode} title={record ? eventLabels[record.eventType] : 'Health event'} description="Health history is preserved as an immutable event record.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to health history</Link>
      {status === 'loading' ? <WorkflowLoading label="health event" />
        : status === 'error' ? <WorkflowError title="Health event could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : !record ? <WorkflowEmpty title="Health event not found" description="This event is not available in the current farm." />
            : <section className="sales-profile-grid">
              <article className="content-card sales-profile-card"><header><div><h3>{record.targetLabel}</h3><p>{formatWorkflowDate(record.recordedOn)}</p></div><HeartPulse size={19} aria-hidden="true" /></header><dl className="workflow-facts"><div><dt>Event</dt><dd>{eventLabels[record.eventType]}</dd></div><div><dt>Description</dt><dd>{record.description}</dd></div><div><dt>Medicine</dt><dd>{record.medicineName ?? 'None recorded'}</dd></div><div><dt>Quantity used</dt><dd>{record.quantity ? `${formatWorkflowQuantity(record.quantity)} ${record.medicineUnit ?? ''}` : '—'}</dd></div><div><dt>Notes</dt><dd>{record.notes || '—'}</dd></div></dl></article>
              <article className="content-card sales-profile-card"><h3>Medicine stock</h3><p>{record.medicineName ? 'The medicine quantity was consumed atomically with this health event.' : 'No medicine consumption was recorded for this event.'}</p><Link className="button button-secondary" to={demoMode ? '/dashboard-demo/inventory' : '/inventory'}>View inventory</Link></article>
            </section>}
    </WorkflowPage>
  )
}
