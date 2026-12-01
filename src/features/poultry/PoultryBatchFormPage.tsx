import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, Info, Save } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getPoultryErrorMessage } from './data/poultryApi'
import { usePoultry } from './PoultryProvider'
import {
  poultryBatchFormSchema,
  type PoultryBatchFormData,
  type PoultryBatchFormValues,
} from './model/poultryFormSchema'
import { poultryPurposes, poultrySpecies, type PoultryBatch, type PoultryBatchInput } from './model/poultryTypes'
import { poultryPurposeLabels, poultrySpeciesLabels } from './poultryUtils'
import { localDateToday } from '../livestock/livestockUtils'

const fieldLabels = [
  ['species', 'Poultry type'],
  ['purpose', 'Batch purpose'],
  ['batchName', 'Batch name'],
  ['acquiredOn', 'Acquisition date'],
  ['initialCount', 'Initial bird count'],
] as const

function getDefaultValues(batch: PoultryBatch | undefined): PoultryBatchFormValues {
  return batch ? {
    species: batch.species,
    purpose: batch.purpose,
    batchName: batch.batchName ?? '',
    acquiredOn: batch.acquiredOn,
    initialCount: String(batch.initialCount),
  } : {
    species: '',
    purpose: '',
    batchName: '',
    acquiredOn: localDateToday(),
    initialCount: '',
  }
}

function PoultryBatchEditor({
  batch,
  initialCountEditable,
}: {
  batch: PoultryBatch | undefined
  initialCountEditable: boolean
}) {
  const { demoMode, pathPrefix, saveBatch } = usePoultry()
  const navigate = useNavigate()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const form = useForm<PoultryBatchFormValues, undefined, PoultryBatchFormData>({
    resolver: zodResolver(poultryBatchFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: getDefaultValues(batch),
  })
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus } = form
  const invalidFields = fieldLabels.filter(([field]) => errors[field])

  useEffect(() => {
    setFocus('species')
  }, [setFocus])

  useEffect(() => {
    if (showErrorSummary) errorSummaryRef.current?.focus()
  }, [showErrorSummary])

  const save: SubmitHandler<PoultryBatchFormData> = async (values) => {
    setSaveError(null)
    setShowErrorSummary(false)
    const input: PoultryBatchInput = {
      ...values,
      batchName: values.batchName,
    }

    try {
      const saved = await saveBatch(input, batch?.id, initialCountEditable)
      navigate(`${pathPrefix}/${saved.id}`, { replace: true })
    } catch (cause) {
      setSaveError(getPoultryErrorMessage(cause))
    }
  }

  const listPath = pathPrefix
  const cancelPath = batch ? `${pathPrefix}/${batch.id}` : listPath

  return (
    <div className="poultry-page livestock-page">
      {demoMode && (
        <div className="poultry-demo-banner livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="poultry-back-link livestock-back-link" to={cancelPath}><ArrowLeft size={17} aria-hidden="true" /> Back to {batch ? 'batch profile' : 'poultry'}</Link>
      <header className="poultry-heading poultry-form-heading livestock-heading livestock-form-heading">
        <div>
          <h2>{batch ? 'Edit poultry batch' : 'Register poultry batch'}</h2>
          <p>{batch ? 'Update batch details while preserving its recorded history.' : 'Record the flock details needed to start its husbandry history.'}</p>
        </div>
      </header>

      {saveError && (
        <div className="poultry-error livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" /><p>{saveError}</p>
        </div>
      )}

      {showErrorSummary && invalidFields.length > 0 && (
        <div className="poultry-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before saving:</strong>
          <ul>
            {invalidFields.map(([field, label]) => (
              <li key={field}><a href={`#poultry-${field}`}>{label}: {errors[field]?.message}</a></li>
            ))}
          </ul>
        </div>
      )}

      <form
        className="poultry-form livestock-form"
        onSubmit={handleSubmit(save, () => setShowErrorSummary(true))}
        noValidate
      >
        <section className="poultry-form-section livestock-form-section" aria-labelledby="poultry-batch-details-heading">
          <header>
            <h3 id="poultry-batch-details-heading">Batch details</h3>
            <p>Required fields are marked with an asterisk.</p>
          </header>
          <div className="poultry-form-grid livestock-form-grid">
            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-species">Poultry type <span aria-hidden="true">*</span></label>
              <select id="poultry-species" aria-invalid={Boolean(errors.species)} aria-describedby={errors.species ? 'poultry-species-error' : undefined} {...register('species')}>
                <option value="">Choose type</option>
                {poultrySpecies.map((value) => <option value={value} key={value}>{poultrySpeciesLabels[value]}</option>)}
              </select>
              {errors.species && <span className="poultry-field-error livestock-field-error" id="poultry-species-error" role="alert">{errors.species.message}</span>}
            </div>

            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-purpose">Batch purpose <span aria-hidden="true">*</span></label>
              <select id="poultry-purpose" aria-invalid={Boolean(errors.purpose)} aria-describedby={errors.purpose ? 'poultry-purpose-error' : undefined} {...register('purpose')}>
                <option value="">Choose purpose</option>
                {poultryPurposes.map((value) => <option value={value} key={value}>{poultryPurposeLabels[value]}</option>)}
              </select>
              {errors.purpose && <span className="poultry-field-error livestock-field-error" id="poultry-purpose-error" role="alert">{errors.purpose.message}</span>}
            </div>

            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-batchName">Batch name or reference</label>
              <input id="poultry-batchName" type="text" autoComplete="off" aria-invalid={Boolean(errors.batchName)} aria-describedby={errors.batchName ? 'poultry-batchName-error' : 'poultry-batchName-help'} {...register('batchName')} />
              {errors.batchName
                ? <span className="poultry-field-error" id="poultry-batchName-error" role="alert">{errors.batchName.message}</span>
                : <span className="poultry-field-help livestock-field-help" id="poultry-batchName-help">Optional. Leave blank to use the type and purpose as a label.</span>}
            </div>

            <div className="poultry-field livestock-field">
              <label htmlFor="poultry-acquiredOn">Acquisition date <span aria-hidden="true">*</span></label>
              <input id="poultry-acquiredOn" type="date" max={localDateToday()} aria-invalid={Boolean(errors.acquiredOn)} aria-describedby={errors.acquiredOn ? 'poultry-acquiredOn-error' : undefined} {...register('acquiredOn')} />
              {errors.acquiredOn && <span className="poultry-field-error livestock-field-error" id="poultry-acquiredOn-error" role="alert">{errors.acquiredOn.message}</span>}
            </div>

            <div className="poultry-field livestock-field poultry-count-field">
              <label htmlFor="poultry-initialCount">Initial bird count <span aria-hidden="true">*</span></label>
              <input
                id="poultry-initialCount"
                type="number"
                min="1"
                max="2147483647"
                step="1"
                inputMode="numeric"
                readOnly={!initialCountEditable}
                aria-readonly={!initialCountEditable}
                aria-invalid={Boolean(errors.initialCount)}
                aria-describedby={errors.initialCount ? 'poultry-initialCount-error' : 'poultry-initialCount-help'}
                {...register('initialCount')}
              />
              {errors.initialCount
                ? <span className="poultry-field-error" id="poultry-initialCount-error" role="alert">{errors.initialCount.message}</span>
                : <span className="poultry-field-help livestock-field-help" id="poultry-initialCount-help">Whole birds only. This is not a purchase or financial record.</span>}
            </div>
          </div>
        </section>

        {batch && !initialCountEditable && (
          <div className="poultry-info-note livestock-form-note" role="note">
            <Info size={19} aria-hidden="true" />
            <p>Bird-count history or sales already exist for this batch. The initial count is locked; use a reasoned count adjustment to correct the current flock count.</p>
          </div>
        )}

        <footer className="poultry-form-actions livestock-form-actions">
          <Link className="button button-secondary" to={cancelPath}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            <Save size={17} aria-hidden="true" /> {isSubmitting ? 'Saving…' : 'Save batch'}
          </button>
        </footer>
      </form>
    </div>
  )
}

export function PoultryBatchFormPage() {
  const { batchId } = useParams()
  const { batches, status, canChangeInitialCount, refresh, pathPrefix } = usePoultry()
  const batch = batchId ? batches.find((record) => record.id === batchId) : undefined
  const [historyStatus, setHistoryStatus] = useState<'loading' | 'ready' | 'error'>(batchId ? 'loading' : 'ready')
  const [initialCountEditable, setInitialCountEditable] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)

  useEffect(() => {
    if (!batchId || status !== 'ready' || !batch) return
    let active = true
    setHistoryStatus('loading')
    setHistoryError(null)
    void canChangeInitialCount(batchId)
      .then((editable) => {
        if (!active) return
        setInitialCountEditable(editable)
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
  }, [batch, batchId, canChangeInitialCount, status])

  if (status === 'loading' || (batchId && historyStatus === 'loading')) {
    return <div className="poultry-page livestock-page"><div className="poultry-skeleton livestock-skeleton poultry-skeleton-wide" aria-label="Loading batch details" /></div>
  }

  if (status === 'error') {
    return <div className="poultry-page livestock-page"><div className="poultry-error livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>Batch details could not be loaded. Return to poultry and try again.</p><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div></div>
  }

  if (batchId && !batch) {
    return <div className="poultry-page livestock-page"><div className="poultry-error livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>This poultry batch could not be found.</p><Link className="button button-secondary" to={pathPrefix}>Back to poultry</Link></div></div>
  }

  if (batchId && historyStatus === 'error') {
    return (
      <div className="poultry-page livestock-page">
        <Link className="poultry-back-link livestock-back-link" to={`${pathPrefix}/${batchId}`}><ArrowLeft size={17} aria-hidden="true" /> Back to batch profile</Link>
        <div className="poultry-error livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Batch history could not be checked</h3><p>{historyError}</p><p>The form stays locked until the database history check succeeds.</p></div>
          <button className="button button-secondary" type="button" onClick={() => { setHistoryStatus('loading'); refresh() }}>Try again</button>
        </div>
      </div>
    )
  }

  return <PoultryBatchEditor key={batchId ?? 'new'} batch={batch} initialCountEditable={initialCountEditable} />
}
