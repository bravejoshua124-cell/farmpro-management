import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, Info, Save } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getPoultryErrorMessage, PoultryEventOutcomeError } from './data/poultryApi'
import { usePoultry } from './PoultryProvider'
import {
  createPoultryEventSchema,
  type PoultryEventFormData,
  type PoultryEventFormValues,
} from './model/poultryFormSchema'
import { poultryEventTypes, type PoultryEventInput, type PoultryEventType } from './model/poultryTypes'
import {
  displayBatchName,
  formatBirdCount,
  formatPoultryDate,
  poultryEventInput,
  poultryEventLabels,
} from './poultryUtils'
import { localDateToday } from '../livestock/livestockUtils'

interface PendingEvent {
  input: PoultryEventInput
  requestId: string
}

const fieldLabels = [
  ['eventType', 'Event type'],
  ['quantity', 'Bird count'],
  ['direction', 'Adjustment direction'],
  ['eventDate', 'Event date'],
  ['reason', 'Reason'],
] as const

function PoultryEventEditor({
  batchId,
  batchName,
  currentCount,
}: {
  batchId: string
  batchName: string
  currentCount: number
}) {
  const { demoMode, pathPrefix, recordEvent } = usePoultry()
  const navigate = useNavigate()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [pendingEvent, setPendingEvent] = useState<PendingEvent | null>(null)
  const [saving, setSaving] = useState(false)
  const [canCancel, setCanCancel] = useState(true)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const schema = useMemo(() => createPoultryEventSchema(currentCount), [currentCount])
  const form = useForm<PoultryEventFormValues, undefined, PoultryEventFormData>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      eventType: currentCount > 0 ? 'death' : 'addition',
      quantity: '1',
      direction: 'decrease',
      eventDate: localDateToday(),
      reason: '',
    },
  })
  const eventType = useWatch({ control: form.control, name: 'eventType' })
  const direction = useWatch({ control: form.control, name: 'direction' })
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus } = form
  const invalidFields = fieldLabels.filter(([field]) => errors[field])

  useEffect(() => {
    setFocus('eventType')
  }, [setFocus])

  useEffect(() => {
    if (showErrorSummary) errorSummaryRef.current?.focus()
  }, [showErrorSummary])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (pendingEvent) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal()
        else dialog.setAttribute('open', '')
      }
      dialog.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus()
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [pendingEvent])

  const stageEvent: SubmitHandler<PoultryEventFormData> = (values) => {
    setSaveError(null)
    setShowErrorSummary(false)
    setCanCancel(true)
    setPendingEvent({
      input: poultryEventInput(values),
      requestId: window.crypto.randomUUID(),
    })
  }

  const confirmEvent = async () => {
    if (!pendingEvent || saving) return
    setSaveError(null)
    setSaving(true)
    setCanCancel(false)
    try {
      await recordEvent(batchId, pendingEvent.input, pendingEvent.requestId)
      navigate(`${pathPrefix}/${batchId}`, { replace: true })
    } catch (cause) {
      setSaveError(getPoultryErrorMessage(cause))
      setCanCancel(cause instanceof PoultryEventOutcomeError && !cause.outcomeUnknown)
    } finally {
      setSaving(false)
    }
  }

  const cancelConfirmation = () => {
    if (saving || !canCancel) return
    setPendingEvent(null)
  }

  const isDecrease = eventType === 'death' || (eventType === 'adjustment' && direction === 'decrease')
  const countLimit = isDecrease ? currentCount : 2_147_483_647
  const adjustmentReasonHelp = eventType === 'adjustment'
    ? 'Required. Explain why the live count needs correction.'
    : 'Optional unless you are making a count adjustment.'

  return (
    <div className="poultry-page livestock-page">
      {demoMode && (
        <div className="poultry-demo-banner livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Events stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="poultry-back-link livestock-back-link" to={`${pathPrefix}/${batchId}`}><ArrowLeft size={17} aria-hidden="true" /> Back to batch profile</Link>
      <header className="poultry-heading poultry-form-heading livestock-heading livestock-form-heading">
        <div>
          <h2>Record flock event</h2>
          <p>Changes are added to the batch history and cannot be edited or deleted.</p>
        </div>
      </header>

      <section className="poultry-current-count poultry-event-current-count" aria-label="Current bird count">
        <div><span>Batch</span><strong>{batchName}</strong></div>
        <div><span>Current birds</span><strong>{formatBirdCount(currentCount)}</strong></div>
      </section>

      {saveError && !pendingEvent && (
        <div className="poultry-error livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" /><p>{saveError}</p>
        </div>
      )}
      {showErrorSummary && invalidFields.length > 0 && (
        <div className="poultry-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before continuing:</strong>
          <ul>
            {invalidFields.map(([field, label]) => (
              <li key={field}><a href={`#poultry-event-${field}`}>{label}: {errors[field]?.message}</a></li>
            ))}
          </ul>
        </div>
      )}

      <form className="poultry-form livestock-form" onSubmit={handleSubmit(stageEvent, () => setShowErrorSummary(true))} noValidate>
        <section className="poultry-form-section livestock-form-section" aria-labelledby="poultry-event-details-heading">
          <header>
            <h3 id="poultry-event-details-heading">Event details</h3>
            <p>Choose the change, amount, and date to add to this batch’s history.</p>
          </header>
          <div className="poultry-form-grid livestock-form-grid">
            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-event-eventType">Event type <span aria-hidden="true">*</span></label>
              <select id="poultry-event-eventType" aria-invalid={Boolean(errors.eventType)} aria-describedby={errors.eventType ? 'poultry-event-eventType-error' : undefined} {...register('eventType')}>
                {poultryEventTypes.map((value: PoultryEventType) => (
                  <option value={value} key={value} disabled={value === 'death' && currentCount === 0}>
                    {poultryEventLabels[value]}
                  </option>
                ))}
              </select>
              {errors.eventType && <span className="poultry-field-error" id="poultry-event-eventType-error" role="alert">{errors.eventType.message}</span>}
            </div>

            {eventType === 'adjustment' && (
              <div className="poultry-field livestock-field">
                <label htmlFor="poultry-event-direction">Adjustment direction <span aria-hidden="true">*</span></label>
                <select id="poultry-event-direction" aria-invalid={Boolean(errors.direction)} aria-describedby="poultry-event-direction-help" {...register('direction')}>
                  <option value="decrease">Decrease current count</option>
                  <option value="increase">Increase current count</option>
                </select>
                <span className="poultry-field-help" id="poultry-event-direction-help">Use this to correct the current flock count with a reason.</span>
              </div>
            )}

            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-event-quantity">Bird count <span aria-hidden="true">*</span></label>
              <input
                id="poultry-event-quantity"
                type="number"
                min="1"
                max={countLimit}
                step="1"
                inputMode="numeric"
                aria-invalid={Boolean(errors.quantity)}
                aria-describedby={errors.quantity ? 'poultry-event-quantity-error' : 'poultry-event-quantity-help'}
                {...register('quantity')}
              />
              {errors.quantity
                ? <span className="poultry-field-error" id="poultry-event-quantity-error" role="alert">{errors.quantity.message}</span>
                : <span className="poultry-field-help livestock-field-help" id="poultry-event-quantity-help">Whole birds only. A decrease cannot exceed the current flock count.</span>}
            </div>

            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-event-eventDate">Event date <span aria-hidden="true">*</span></label>
              <input id="poultry-event-eventDate" type="date" aria-invalid={Boolean(errors.eventDate)} aria-describedby={errors.eventDate ? 'poultry-event-eventDate-error' : undefined} {...register('eventDate')} />
              {errors.eventDate && <span className="poultry-field-error" id="poultry-event-eventDate-error" role="alert">{errors.eventDate.message}</span>}
            </div>

            <div className="poultry-field livestock-field poultry-reason-field">
              <label htmlFor="poultry-event-reason">Reason {eventType === 'adjustment' && <span aria-hidden="true">*</span>}</label>
              <textarea
                id="poultry-event-reason"
                rows={3}
                aria-invalid={Boolean(errors.reason)}
                aria-describedby={errors.reason ? 'poultry-event-reason-error' : 'poultry-event-reason-help'}
                {...register('reason')}
              />
              {errors.reason
                ? <span className="poultry-field-error" id="poultry-event-reason-error" role="alert">{errors.reason.message}</span>
                : <span className="poultry-field-help livestock-field-help" id="poultry-event-reason-help">{adjustmentReasonHelp}</span>}
            </div>
          </div>
        </section>

        <div className="poultry-info-note livestock-form-note" role="note">
          <Info size={19} aria-hidden="true" />
          <p>Bird counts also account for linked sales. This event is permanent history; correct a mistake with a separate reasoned adjustment.</p>
        </div>

        <footer className="poultry-form-actions livestock-form-actions">
          <Link className="button button-secondary" to={`${pathPrefix}/${batchId}`}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            <Save size={17} aria-hidden="true" /> Review event
          </button>
        </footer>
      </form>

      <dialog
        ref={dialogRef}
        className="poultry-confirm-dialog"
        aria-labelledby="poultry-confirm-title"
        onCancel={(event) => {
          event.preventDefault()
          cancelConfirmation()
        }}
      >
        {pendingEvent && (
          <div className="poultry-dialog-content">
            <span className="poultry-dialog-icon" aria-hidden="true"><Info size={22} /></span>
            <h3 id="poultry-confirm-title">Record this permanent event?</h3>
            <p>This will add the following change to <strong>{batchName}</strong> and cannot be undone.</p>
            <dl className="poultry-confirm-summary">
              <div><dt>Event</dt><dd>{poultryEventLabels[pendingEvent.input.eventType]}</dd></div>
              <div><dt>Bird count</dt><dd>{pendingEvent.input.quantityChange > 0 ? '+' : ''}{formatBirdCount(pendingEvent.input.quantityChange)}</dd></div>
              <div><dt>Date</dt><dd>{formatPoultryDate(pendingEvent.input.eventDate)}</dd></div>
              {pendingEvent.input.reason && <div><dt>Reason</dt><dd>{pendingEvent.input.reason}</dd></div>}
            </dl>
            {saveError && <p className="poultry-dialog-error" role="alert">{saveError}</p>}
            {!canCancel && !saving && (
              <p className="poultry-dialog-help" role="status">The result is not confirmed. Retry this exact request to safely resolve it.</p>
            )}
            <div className="poultry-dialog-actions">
              <button className="button button-secondary" type="button" disabled={!canCancel || saving} onClick={cancelConfirmation} data-initial-focus>
                Cancel
              </button>
              <button className="button button-primary" type="button" disabled={saving} onClick={confirmEvent}>
                {saving ? 'Recording…' : canCancel ? 'Record event' : 'Retry same event'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}

export function PoultryEventFormPage() {
  const { batchId } = useParams()
  const { batches, status, refresh, pathPrefix } = usePoultry()
  const batch = batchId ? batches.find((record) => record.id === batchId) : undefined

  if (status === 'loading') {
    return <div className="poultry-page livestock-page"><div className="poultry-skeleton livestock-skeleton poultry-skeleton-wide" aria-label="Loading batch details" /></div>
  }
  if (status === 'error') {
    return <div className="poultry-page livestock-page"><div className="poultry-error livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>Poultry records could not be loaded.</p><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div></div>
  }
  if (!batch || !batchId) {
    return <div className="poultry-page livestock-page"><div className="poultry-error livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>This poultry batch could not be found.</p><Link className="button button-secondary" to={pathPrefix}>Back to poultry</Link></div></div>
  }
  return (
    <PoultryEventEditor
      key={`${batch.id}-${batch.currentCount}`}
      batchId={batch.id}
      batchName={displayBatchName(batch)}
      currentCount={batch.currentCount}
    />
  )
}
