import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, CalendarDays, CircleAlert, HeartPulse, PencilLine, Sprout } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { getLivestockErrorMessage } from './data/livestockApi'
import { useLivestock } from './LivestockProvider'
import type { AnimalHistory } from './model/livestockTypes'
import { animalDisplayName, animalParentLabel, formatLivestockDate, localDateToday, speciesLabels, statusLabels } from './livestockUtils'

function formatMoney(amount: number | string, currencyCode: string) {
  const wholeUnits = new Intl.NumberFormat('en-UG', { maximumFractionDigits: 0 }).format(BigInt(amount))
  return `${currencyCode} ${wholeUnits}`
}

function HistoryEmpty({ children }: { children: string }) {
  return <p className="livestock-history-empty">{children}</p>
}

export function AnimalProfilePage() {
  const { animalId } = useParams()
  const { animals, status, error, refresh, pathPrefix, demoMode, getHistory, markDead } = useLivestock()
  const { farm } = useFarm()
  const animal = animals.find((entry) => entry.id === animalId)
  const [history, setHistory] = useState<AnimalHistory | null>(null)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [deathFormOpen, setDeathFormOpen] = useState(false)
  const [deathDate, setDeathDate] = useState(localDateToday())
  const [deathDescription, setDeathDescription] = useState('')
  const [deathRequestId, setDeathRequestId] = useState<string | null>(null)
  const [deathError, setDeathError] = useState<string | null>(null)
  const [savingDeath, setSavingDeath] = useState(false)
  const [deathSaved, setDeathSaved] = useState(false)

  useEffect(() => {
    if (!animal || status !== 'ready') return
    let active = true
    setHistory(null)
    setHistoryError(null)
    void getHistory(animal.id)
      .then((records) => {
        if (active) setHistory(records)
      })
      .catch((cause: unknown) => {
        if (active) {
          setHistoryError(cause instanceof Error ? cause.message : 'Animal history could not be loaded.')
        }
      })
    return () => {
      active = false
    }
  }, [animal, getHistory, status])

  const parents = useMemo(() => new Map(animals.map((entry) => [entry.id, entry])), [animals])
  const dam = parents.get(animal?.damId ?? '')
  const sire = parents.get(animal?.sireId ?? '')
  const modulePath = demoMode ? '/dashboard-demo' : ''

  const submitDeath = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!animal || !deathDescription.trim()) {
      setDeathError('Enter a description for the death record.')
      return
    }
    setDeathError(null)
    setSavingDeath(true)
    const requestId = deathRequestId ?? window.crypto.randomUUID()
    setDeathRequestId(requestId)
    try {
      await markDead(animal.id, requestId, deathDate, deathDescription.trim())
      setDeathSaved(true)
      setDeathFormOpen(false)
      setDeathRequestId(null)
      setDeathDescription('')
    } catch (cause) {
      setDeathError(getLivestockErrorMessage(cause))
    } finally {
      setSavingDeath(false)
    }
  }

  if (status === 'loading') {
    return <section className="livestock-loading" aria-label="Loading animal profile" aria-live="polite"><span className="livestock-skeleton livestock-skeleton-wide" /><span className="livestock-skeleton" /></section>
  }

  if (status === 'error') {
    return (
      <section className="livestock-error" role="alert">
        <CircleAlert size={20} aria-hidden="true" />
        <div><h3>Animal profile is unavailable</h3><p>{error}</p></div>
        <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
      </section>
    )
  }

  if (!animal) {
    return (
      <section className="livestock-empty">
        <h3>Animal not found</h3>
        <p>This record may not belong to your farm or may no longer be available.</p>
        <Link className="button button-secondary" to={pathPrefix}>Back to livestock</Link>
      </section>
    )
  }

  return (
    <div className="livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> This fictional animal history is local to the preview and is not connected to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to livestock</Link>

      <header className="animal-profile-heading">
        <div className="animal-profile-title">
          <span className="animal-profile-mark" aria-hidden="true"><Sprout size={24} /></span>
          <div>
            <h2>{animalDisplayName(animal)}</h2>
            <p>{[speciesLabels[animal.species], animal.tagCode].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="animal-profile-actions">
          <Link className="button button-secondary" to={`${pathPrefix}/${animal.id}/edit`}><PencilLine size={16} aria-hidden="true" /> Edit record</Link>
          {animal.status === 'active' && !deathFormOpen && (
            <button
              className="button button-danger-secondary"
              type="button"
              onClick={() => {
                setDeathRequestId(window.crypto.randomUUID())
                setDeathDate(localDateToday())
                setDeathError(null)
                setDeathFormOpen(true)
              }}
            >
              <HeartPulse size={17} aria-hidden="true" /> Record death
            </button>
          )}
        </div>
      </header>

      {deathSaved && <p className="livestock-success" role="status" aria-live="polite">Death record saved. Animal status is now deceased.</p>}

      {deathFormOpen && (
        <section className="livestock-death-form" aria-labelledby="death-form-heading">
          <div>
            <h3 id="death-form-heading">Record a death</h3>
            <p>This creates an immutable health record and changes the calculated animal status to deceased. It cannot be reversed in the app.</p>
          </div>
          {deathError && <p className="livestock-field-error" role="alert">{deathError}</p>}
          <form onSubmit={(event) => void submitDeath(event)}>
            <div className="livestock-form-grid">
              <div className="livestock-field">
                <label htmlFor="death-date">Date <span aria-hidden="true">*</span></label>
                <input id="death-date" type="date" max={localDateToday()} value={deathDate} onChange={(event) => setDeathDate(event.target.value)} required />
              </div>
              <div className="livestock-field">
                <label htmlFor="death-description">Description <span aria-hidden="true">*</span></label>
                <input id="death-description" type="text" value={deathDescription} onChange={(event) => setDeathDescription(event.target.value)} required />
              </div>
            </div>
            <div className="livestock-form-actions">
              <button className="button button-secondary" type="button" disabled={savingDeath} onClick={() => {
                setDeathFormOpen(false)
                setDeathRequestId(null)
                setDeathError(null)
              }}>Cancel</button>
              <button className="button button-danger" type="submit" disabled={savingDeath || !deathDescription.trim() || !deathDate}>
                {savingDeath ? 'Saving death record…' : 'Confirm death record'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="animal-facts" aria-labelledby="animal-facts-heading">
        <div className="animal-section-heading">
          <div><h3 id="animal-facts-heading">Animal details</h3><p>Identification, classification, and current status</p></div>
          <span className={`animal-status animal-status-${animal.status}`}>{statusLabels[animal.status]}</span>
        </div>
        <dl className="animal-facts-grid">
          <div><dt>Species</dt><dd>{speciesLabels[animal.species]}</dd></div>
          <div><dt>Tag or identification</dt><dd>{animal.tagCode || 'Not recorded'}</dd></div>
          <div><dt>Sex</dt><dd>{animal.sex ? animal.sex[0].toUpperCase() + animal.sex.slice(1) : 'Not recorded'}</dd></div>
          <div><dt>Birth date</dt><dd>{formatLivestockDate(animal.birthDate)}</dd></div>
          <div><dt>Acquired on</dt><dd>{formatLivestockDate(animal.acquiredOn)}</dd></div>
          <div><dt>Dam</dt><dd>{dam ? <Link className="livestock-secondary-link" to={`${pathPrefix}/${dam.id}`}>{animalParentLabel(dam)}</Link> : animalParentLabel(dam)}</dd></div>
          <div><dt>Sire</dt><dd>{sire ? <Link className="livestock-secondary-link" to={`${pathPrefix}/${sire.id}`}>{animalParentLabel(sire)}</Link> : animalParentLabel(sire)}</dd></div>
        </dl>
        <p className="animal-status-note">Status is derived from the farm’s sale and health records; it is not editable.</p>
      </section>

      {historyError ? (
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Animal history could not be loaded</h3><p>{historyError}</p></div>
          <button className="button button-secondary" type="button" onClick={() => {
            setHistoryError(null)
            setHistory(null)
            void getHistory(animal.id).then(setHistory).catch((cause: unknown) => (
              setHistoryError(cause instanceof Error ? cause.message : 'Animal history could not be loaded.')
            ))
          }}>Try again</button>
        </section>
      ) : !history ? (
        <section className="livestock-loading" aria-label="Loading animal history" aria-live="polite"><span className="livestock-skeleton livestock-skeleton-wide" /><span className="livestock-skeleton" /></section>
      ) : (
        <div className="animal-history">
          <section className="animal-history-section" aria-labelledby="animal-activity-heading">
            <div className="animal-section-heading">
              <div><h3 id="animal-activity-heading">Activity</h3><p>Production, inventory use, and sale history</p></div>
              <CalendarDays size={19} aria-hidden="true" />
            </div>
            {history.activity.length ? (
              <ol className="animal-history-list">
                {history.activity.map((record) => (
                  <li key={record.id}>
                    <div><strong>{record.title}</strong><span>{record.detail}{record.amount !== undefined && farm ? ` · ${formatMoney(record.amount, farm.currencyCode)}` : ''}</span></div>
                    <time dateTime={record.date}>{formatLivestockDate(record.date)}</time>
                  </li>
                ))}
              </ol>
            ) : <HistoryEmpty>No activity has been recorded for this animal.</HistoryEmpty>}
          </section>

          <section className="animal-history-section" aria-labelledby="animal-health-heading">
            <div className="animal-section-heading">
              <div><h3 id="animal-health-heading">Health history</h3><p>Read-only health events and treatments</p></div>
              <HeartPulse size={19} aria-hidden="true" />
            </div>
            {history.health.length ? (
              <ol className="animal-history-list">
                {history.health.map((record) => (
                  <li key={record.id}>
                    <div>
                      <strong>{record.eventType.replaceAll('_', ' ')}</strong>
                      <span>{record.description}{record.medicineName ? ` · ${record.medicineName}` : ''}</span>
                      {record.notes && <span>{record.notes}</span>}
                      <Link className="livestock-secondary-link" to={`${modulePath}/health/${record.id}`}>Open health record</Link>
                    </div>
                    <time dateTime={record.recordedOn}>{formatLivestockDate(record.recordedOn)}</time>
                  </li>
                ))}
              </ol>
            ) : <HistoryEmpty>No health events have been recorded for this animal.</HistoryEmpty>}
          </section>

          <section className="animal-history-section" aria-labelledby="animal-breeding-heading">
            <div className="animal-section-heading">
              <div><h3 id="animal-breeding-heading">Breeding history</h3><p>Recorded events and linked parentage</p></div>
              <Sprout size={19} aria-hidden="true" />
            </div>
            {history.breeding.length ? (
              <ol className="animal-history-list">
                {history.breeding.map((record) => (
                  <li key={record.id}>
                    <div>
                      <strong>{record.eventType.replaceAll('_', ' ')}</strong>
                      <span>{record.role === 'dam' ? 'Dam' : 'Sire'}{record.otherParent ? ` · with ${record.otherParent}` : ''}</span>
                      {record.result && <span>Result: {record.result.replaceAll('_', ' ')}</span>}
                      {record.expectedDueDate && <span>Expected date: {formatLivestockDate(record.expectedDueDate)}</span>}
                      {record.notes && <span>{record.notes}</span>}
                      <Link className="livestock-secondary-link" to={`${modulePath}/breeding/${record.id}`}>Open breeding event</Link>
                    </div>
                    <time dateTime={record.eventDate}>{formatLivestockDate(record.eventDate)}</time>
                  </li>
                ))}
              </ol>
            ) : <HistoryEmpty>No breeding events have been recorded for this animal.</HistoryEmpty>}
          </section>
        </div>
      )}
    </div>
  )
}
