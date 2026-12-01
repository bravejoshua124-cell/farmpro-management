import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, CircleAlert, Edit3, Info, Plus } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { getPoultryErrorMessage } from './data/poultryApi'
import { usePoultry } from './PoultryProvider'
import type { PoultryBatch, PoultryBatchHistory } from './model/poultryTypes'
import {
  displayBatchName,
  formatBirdCount,
  formatPoultryDate,
  getPoultryStatus,
  poultryEventLabels,
  poultryPurposeLabels,
  poultrySpeciesLabels,
  poultryStatusLabel,
} from './poultryUtils'

function BatchIdentity({ batch, pathPrefix }: { batch: PoultryBatch; pathPrefix: string }) {
  const status = getPoultryStatus(batch.currentCount)
  return (
    <>
      <div className="poultry-profile-title">
        <div>
          <Link className="poultry-back-link livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to poultry</Link>
          <h2>{displayBatchName(batch)}</h2>
          <p>{poultrySpeciesLabels[batch.species]} · {poultryPurposeLabels[batch.purpose]}</p>
        </div>
        <span className={`poultry-status poultry-status-${status}`}>{poultryStatusLabel(status)}</span>
      </div>

      <section className="poultry-current-count poultry-profile-count" aria-label="Batch bird counts">
        <div><span>Current birds</span><strong>{formatBirdCount(batch.currentCount)}</strong></div>
        <div><span>Initial birds</span><strong>{formatBirdCount(batch.initialCount)}</strong></div>
        <div><span>Acquired</span><strong>{formatPoultryDate(batch.acquiredOn)}</strong></div>
        <div><span>Batch purpose</span><strong>{poultryPurposeLabels[batch.purpose]}</strong></div>
      </section>
    </>
  )
}

function EventHistory({ history }: { history: PoultryBatchHistory }) {
  return (
    <section className="poultry-history-section animal-history-section" aria-labelledby="poultry-event-history-heading">
      <header className="poultry-history-heading">
        <div>
          <h3 id="poultry-event-history-heading">Flock count history</h3>
          <p>Permanent bird additions, losses, and reasoned adjustments.</p>
        </div>
        <span>{history.events.length} {history.events.length === 1 ? 'event' : 'events'}</span>
      </header>
      {history.events.length === 0 ? (
        <p className="poultry-history-empty">No flock events have been recorded for this batch.</p>
      ) : (
        <ol className="poultry-event-list animal-history-list">
          {history.events.map((event) => (
            <li key={event.id}>
              <span className={`poultry-event-mark poultry-event-mark-${event.quantityChange < 0 ? 'decrease' : 'increase'}`} aria-hidden="true" />
              <div className="poultry-event-copy">
                <strong>{poultryEventLabels[event.eventType]}</strong>
                <span>{formatPoultryDate(event.eventDate)}{event.reason ? ` · ${event.reason}` : ''}</span>
              </div>
              <strong className={event.quantityChange < 0 ? 'poultry-change-negative' : 'poultry-change-positive'}>
                {event.quantityChange > 0 ? '+' : ''}{formatBirdCount(event.quantityChange)}
              </strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function HealthHistory({ history }: { history: PoultryBatchHistory }) {
  return (
    <section className="poultry-history-section animal-history-section" aria-labelledby="poultry-health-history-heading">
      <header className="poultry-history-heading">
        <div>
          <h3 id="poultry-health-history-heading">Health records</h3>
          <p>Read-only health history linked to this batch.</p>
        </div>
        <span>{history.health.length} {history.health.length === 1 ? 'record' : 'records'}</span>
      </header>
      {history.health.length === 0 ? (
        <p className="poultry-history-empty">No health records are linked to this batch.</p>
      ) : (
        <ol className="poultry-history-list animal-history-list">
          {history.health.map((record) => (
            <li key={record.id}>
              <div><strong>{record.eventType}</strong><span>{formatPoultryDate(record.recordedOn)}</span></div>
              <p>{record.description}</p>
              {record.medicineName && <span className="poultry-history-detail">Medicine: {record.medicineName}</span>}
              {record.notes && <span className="poultry-history-detail">{record.notes}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function ActivityHistory({ history }: { history: PoultryBatchHistory }) {
  return (
    <section className="poultry-history-section animal-history-section" aria-labelledby="poultry-activity-history-heading">
      <header className="poultry-history-heading">
        <div>
          <h3 id="poultry-activity-history-heading">Linked activity</h3>
          <p>Production, feed use, and bird sales are shown from their source records.</p>
        </div>
        <span>{history.activity.length} {history.activity.length === 1 ? 'record' : 'records'}</span>
      </header>
      {history.activity.length === 0 ? (
        <p className="poultry-history-empty">No production, inventory, or sales activity is linked to this batch.</p>
      ) : (
        <ol className="poultry-history-list animal-history-list poultry-activity-list">
          {history.activity.map((record) => (
            <li key={record.id}>
              <div><strong>{record.title}</strong><span>{formatPoultryDate(record.date)}</span></div>
              <p>{record.detail}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function PoultryBatchProfilePage() {
  const { batchId } = useParams()
  const { batches, status, error, refresh, demoMode, getHistory, pathPrefix } = usePoultry()
  const batch = batchId ? batches.find((record) => record.id === batchId) : undefined
  const [history, setHistory] = useState<PoultryBatchHistory | null>(null)
  const [historyStatus, setHistoryStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyKey, setHistoryKey] = useState(0)

  useEffect(() => {
    if (!batchId || !batch || status !== 'ready') return
    let active = true
    setHistoryStatus('loading')
    setHistoryError(null)
    void getHistory(batchId)
      .then((records) => {
        if (!active) return
        setHistory(records)
        setHistoryStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setHistoryError(getPoultryErrorMessage(cause))
        setHistoryStatus('error')
      })
    return () => {
      active = false
    }
  }, [batch, batchId, getHistory, historyKey, status])

  const retryHistory = useCallback(() => setHistoryKey((key) => key + 1), [])

  if (status === 'loading') {
    return <div className="poultry-page livestock-page"><div className="poultry-skeleton livestock-skeleton poultry-skeleton-wide" aria-label="Loading poultry batch" /></div>
  }
  if (status === 'error') {
    return <div className="poultry-page livestock-page"><div className="poultry-error livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>{error}</p><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div></div>
  }
  if (!batch || !batchId) {
    return <div className="poultry-page livestock-page"><div className="poultry-error livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>This poultry batch could not be found.</p><Link className="button button-secondary" to={pathPrefix}>Back to poultry</Link></div></div>
  }

  return (
    <div className="poultry-page livestock-page poultry-profile-page">
      {demoMode && (
        <div className="poultry-demo-banner livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional records stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <BatchIdentity batch={batch} pathPrefix={pathPrefix} />

      <nav className="poultry-profile-actions animal-profile-actions" aria-label="Batch actions">
        <Link className="button button-secondary" to={`${pathPrefix}/${batch.id}/edit`}><Edit3 size={17} aria-hidden="true" /> Edit batch</Link>
        <Link className="button button-primary" to={`${pathPrefix}/${batch.id}/events/new`}><Plus size={17} aria-hidden="true" /> Record flock event</Link>
      </nav>

      {historyStatus === 'loading' && (
        <section className="poultry-loading livestock-loading" aria-label="Loading batch history" aria-live="polite">
          <span className="poultry-skeleton livestock-skeleton poultry-skeleton-wide" />
          <span className="poultry-skeleton livestock-skeleton" />
          <span className="poultry-skeleton livestock-skeleton" />
        </section>
      )}
      {historyStatus === 'error' && (
        <section className="poultry-error livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Batch history is unavailable</h3><p>{historyError}</p></div>
          <button className="button button-secondary" type="button" onClick={retryHistory}>Try again</button>
        </section>
      )}
      {historyStatus === 'ready' && history && (
        <div className="poultry-history-grid">
          <EventHistory history={history} />
          <HealthHistory history={history} />
          <ActivityHistory history={history} />
        </div>
      )}

      {history?.hasInitialCountHistory && (
        <p className="poultry-profile-footnote"><Info size={15} aria-hidden="true" /> Initial bird count is locked because batch history or sales exist.</p>
      )}
    </div>
  )
}
