import { useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, Search } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getWorkflowErrorMessage, useWorkflows } from './WorkflowProvider'
import { fieldError, localDateToday, WorkflowEmpty, WorkflowError, WorkflowLoading, WorkflowPage, WorkflowValidationSummary } from './WorkflowShared'
import { breedingEventSchema } from './workflowSchemas'
import { formatWorkflowDate, isWithinDateRange } from './workflowUtils'

const breedingLabels = { mating: 'Mating', pregnancy_check: 'Pregnancy check', birth: 'Birth' } as const

export function BreedingListPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const [search, setSearch] = useState('')
  const [eventType, setEventType] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const rows = useMemo(() => data.breeding.filter((record) => (
    `${record.damLabel} ${record.sireLabel ?? ''} ${record.result ?? ''} ${record.notes ?? ''}`.toLowerCase().includes(search.toLowerCase())
    && (!eventType || record.eventType === eventType)
    && isWithinDateRange(record.eventDate, dateFrom, dateTo)
  )).sort((a, b) => b.eventDate.localeCompare(a.eventDate)), [data.breeding, dateFrom, dateTo, eventType, search])
  return (
    <WorkflowPage demoMode={demoMode} title="Breeding" description="Track mating, pregnancy checks, and births in the farm's append-only history." action={<Link className="button button-primary" to={`${pathPrefix}/new`}><Plus size={17} aria-hidden="true" /> Record breeding event</Link>}>
      <div className="workflow-tally" aria-live="polite"><strong>{rows.length}</strong><span>breeding events in view</span></div>
      {status === 'loading' ? <WorkflowLoading label="breeding events" />
        : status === 'error' ? <WorkflowError title="Breeding history could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : data.breeding.length === 0 ? <WorkflowEmpty title="No breeding events recorded" description="Record an event to start the animal breeding history." action={<Link className="button button-primary" to={`${pathPrefix}/new`}>Record breeding event</Link>} />
            : <section className="livestock-records sales-records" aria-label="Breeding register">
              <div className="workflow-filter-row"><label className="livestock-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search breeding events</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search dam, sire, result" /></label>
                <label><span className="sr-only">Filter breeding event</span><select aria-label="Filter breeding event" value={eventType} onChange={(event) => setEventType(event.target.value)}><option value="">All event types</option>{Object.entries(breedingLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                <label className="sales-date-filter"><span>From</span><input aria-label="Breeding events from date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
                <label className="sales-date-filter"><span>To</span><input aria-label="Breeding events to date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
              </div>
              {rows.length === 0 ? <WorkflowEmpty title="No events match those filters" description="Adjust the search, event type, or date range." /> : <>
                <div className="sales-table-wrap livestock-table-wrap"><table className="sales-table livestock-table"><caption className="sr-only">Breeding activity history</caption><thead><tr><th scope="col">Date</th><th scope="col">Event</th><th scope="col">Dam</th><th scope="col">Sire</th><th scope="col">Result</th><th scope="col">Due date</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>{rows.map((row) => <tr key={row.id}><td>{formatWorkflowDate(row.eventDate)}</td><td>{breedingLabels[row.eventType]}</td><td>{row.damLabel}</td><td>{row.sireLabel ?? '—'}</td><td>{row.result?.replace('_', ' ') ?? '—'}</td><td>{formatWorkflowDate(row.expectedDueDate)}</td><td><Link className="livestock-secondary-link" to={`${pathPrefix}/${row.id}`}>View</Link></td></tr>)}</tbody>
                </table></div>
                <ul className="sales-mobile-list" aria-label="Breeding events">{rows.map((row) => <li key={row.id}><Link className="sales-mobile-record" to={`${pathPrefix}/${row.id}`}><span className="sales-mobile-title"><strong>{breedingLabels[row.eventType]} · {row.damLabel}</strong><span>{formatWorkflowDate(row.eventDate)}</span></span><span>Sire: {row.sireLabel ?? 'Not recorded'}</span><span>{row.result?.replace('_', ' ') ?? 'No result'}{row.expectedDueDate ? ` · Due ${formatWorkflowDate(row.expectedDueDate)}` : ''}</span></Link></li>)}</ul>
              </>}
            </section>}
    </WorkflowPage>
  )
}

export function BreedingFormPage() {
  const { data, status, error, refresh, demoMode, pathPrefix, saveBreedingEvent } = useWorkflows()
  const navigate = useNavigate()
  const [damId, setDamId] = useState('')
  const [sireId, setSireId] = useState('')
  const [eventType, setEventType] = useState<'mating' | 'pregnancy_check' | 'birth'>('mating')
  const [eventDate, setEventDate] = useState(localDateToday())
  const [result, setResult] = useState<'pregnant' | 'not_pregnant' | 'unknown' | ''>('')
  const [expectedDueDate, setExpectedDueDate] = useState('')
  const [notes, setNotes] = useState('')
  const [issues, setIssues] = useState<{ path: PropertyKey[]; message: string }[]>([])
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const dam = data.animals.find((animal) => animal.id === damId)
  const dams = data.animals.filter((animal) => animal.sex !== 'male')
  const sires = data.animals.filter((animal) => animal.sex !== 'female' && animal.id !== damId && (!dam || animal.species === dam.species))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    const parsed = breedingEventSchema.safeParse({ damId, sireId, eventType, eventDate, result, expectedDueDate, notes })
    if (!parsed.success) {
      setIssues(parsed.error.issues)
      setShowErrorSummary(true)
      return
    }
    setIssues([])
    setShowErrorSummary(false)
    setSaving(true)
    try {
      const id = await saveBreedingEvent({
        damId: parsed.data.damId,
        sireId: parsed.data.sireId || null,
        eventType: parsed.data.eventType,
        eventDate: parsed.data.eventDate,
        result: parsed.data.result,
        expectedDueDate: parsed.data.expectedDueDate || null,
        notes: parsed.data.notes || null,
      })
      navigate(`${pathPrefix}/${id}`, { replace: true })
    } catch (cause) {
      setSaveError(getWorkflowErrorMessage(cause))
    } finally {
      setSaving(false)
    }
  }
  const issueFor = (field: string) => fieldError(issues, field)
  const validationItems = [
    { id: 'breeding-date', label: 'Event date', message: issueFor('eventDate') },
    { id: 'breeding-dam', label: 'Dam', message: issueFor('damId') },
    { id: 'breeding-sire', label: 'Sire', message: issueFor('sireId') },
    { id: 'breeding-result', label: 'Result', message: issueFor('result') },
    { id: 'breeding-due-date', label: 'Expected due date', message: issueFor('expectedDueDate') },
  ]
  return (
    <WorkflowPage demoMode={demoMode} title="Record breeding event" description="Breeding events become part of the animal's permanent activity history.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to breeding</Link>
      {status === 'loading' ? <WorkflowLoading label="breeding options" />
        : status === 'error' ? <WorkflowError title="Breeding options could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : <form className="livestock-form sales-form workflow-form" noValidate onSubmit={submit}>
        <WorkflowValidationSummary items={validationItems} title="Review these fields before recording." visible={showErrorSummary} />
        <section className="livestock-form-section"><header><h3>Breeding details</h3><p>Animal sex and species are checked against the selected farm records.</p></header>
          <div className="livestock-form-grid sales-detail-grid">
            <div className="livestock-field"><label htmlFor="breeding-type">Event type</label><select id="breeding-type" value={eventType} onChange={(event) => { const next = event.target.value as typeof eventType; setEventType(next); if (next !== 'pregnancy_check') setResult('') }}><option value="mating">Mating</option><option value="pregnancy_check">Pregnancy check</option><option value="birth">Birth</option></select></div>
            <div className="livestock-field"><label htmlFor="breeding-date">Event date</label><input id="breeding-date" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} aria-invalid={Boolean(issueFor('eventDate'))} />{issueFor('eventDate') && <span className="livestock-field-error" role="alert">{issueFor('eventDate')}</span>}</div>
            <div className="livestock-field"><label htmlFor="breeding-dam">Dam</label><select id="breeding-dam" value={damId} onChange={(event) => { setDamId(event.target.value); setSireId('') }} aria-invalid={Boolean(issueFor('damId'))}><option value="">Choose a female animal</option>{dams.map((animal) => <option key={animal.id} value={animal.id}>{animal.label} · {animal.species}</option>)}</select>{issueFor('damId') && <span className="livestock-field-error" role="alert">{issueFor('damId')}</span>}</div>
            <div className="livestock-field"><label htmlFor="breeding-sire">Sire <span className="sales-optional">(optional)</span></label><select id="breeding-sire" value={sireId} onChange={(event) => setSireId(event.target.value)} aria-invalid={Boolean(issueFor('sireId'))}><option value="">Not recorded</option>{sires.map((animal) => <option key={animal.id} value={animal.id}>{animal.label} · {animal.species}</option>)}</select>{issueFor('sireId') && <span className="livestock-field-error" role="alert">{issueFor('sireId')}</span>}</div>
            {eventType === 'pregnancy_check' && <div className="livestock-field"><label htmlFor="breeding-result">Result</label><select id="breeding-result" value={result} onChange={(event) => setResult(event.target.value as typeof result)} aria-invalid={Boolean(issueFor('result'))}><option value="">Choose result</option><option value="pregnant">Pregnant</option><option value="not_pregnant">Not pregnant</option><option value="unknown">Unknown</option></select>{issueFor('result') && <span className="livestock-field-error" role="alert">{issueFor('result')}</span>}</div>}
            <div className="livestock-field"><label htmlFor="breeding-due-date">Expected due date <span className="sales-optional">(optional)</span></label><input id="breeding-due-date" type="date" min={eventDate} value={expectedDueDate} onChange={(event) => setExpectedDueDate(event.target.value)} aria-invalid={Boolean(issueFor('expectedDueDate'))} />{issueFor('expectedDueDate') && <span className="livestock-field-error" role="alert">{issueFor('expectedDueDate')}</span>}</div>
            <div className="livestock-field sales-field-wide"><label htmlFor="breeding-notes">Notes <span className="sales-optional">(optional)</span></label><textarea id="breeding-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
          </div>
          {saveError && <p className="workflow-form-error" role="alert">{saveError}</p>}
        </section>
        <footer className="livestock-form-actions"><Link className="button button-secondary" to={pathPrefix}>Cancel</Link><button className="button button-primary" type="submit" disabled={saving || dams.length === 0}>{saving ? 'Saving…' : 'Record event'}</button></footer>
        {dams.length === 0 && <p className="sales-source-note">An active female animal is needed to record breeding activity.</p>}
          </form>}
    </WorkflowPage>
  )
}

export function BreedingDetailsPage() {
  const { data, status, error, refresh, demoMode, pathPrefix } = useWorkflows()
  const { breedingId } = useParams()
  const record = data.breeding.find((entry) => entry.id === breedingId)
  return (
    <WorkflowPage demoMode={demoMode} title={record ? breedingLabels[record.eventType] : 'Breeding event'} description="Breeding activity is append-only and cannot be edited or deleted.">
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to breeding</Link>
      {status === 'loading' ? <WorkflowLoading label="breeding event" />
        : status === 'error' ? <WorkflowError title="Breeding event could not be loaded" message={error ?? 'Try again.'} onRetry={refresh} />
          : !record ? <WorkflowEmpty title="Breeding event not found" description="This event is not available in the current farm." />
            : <section className="sales-profile-grid"><article className="content-card sales-profile-card"><h3>{record.damLabel}</h3><dl className="workflow-facts"><div><dt>Event</dt><dd>{breedingLabels[record.eventType]}</dd></div><div><dt>Date</dt><dd>{formatWorkflowDate(record.eventDate)}</dd></div><div><dt>Sire</dt><dd>{record.sireLabel ?? 'Not recorded'}</dd></div><div><dt>Result</dt><dd>{record.result?.replace('_', ' ') ?? '—'}</dd></div><div><dt>Expected due date</dt><dd>{formatWorkflowDate(record.expectedDueDate)}</dd></div><div><dt>Notes</dt><dd>{record.notes || '—'}</dd></div></dl></article></section>}
    </WorkflowPage>
  )
}
