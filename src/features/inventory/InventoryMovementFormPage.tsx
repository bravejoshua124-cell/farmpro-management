import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, Info, Save } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  getInventoryErrorMessage,
  InventoryOperationOutcomeError,
} from './data/inventoryApi'
import { useInventory } from './InventoryProvider'
import {
  inventoryAdjustmentFormSchema,
  inventoryConsumptionFormSchema,
  type InventoryAdjustmentFormData,
  type InventoryAdjustmentFormValues,
  type InventoryConsumptionFormData,
  type InventoryConsumptionFormValues,
} from './model/inventoryFormSchema'
import type {
  InventoryAdjustmentInput,
  InventoryConsumptionInput,
  InventoryItem,
  InventoryMovement,
  InventorySourceOption,
} from './model/inventoryTypes'
import { formatInventoryDate, formatInventoryQuantity } from './inventoryUtils'
import { localDateToday } from '../livestock/livestockUtils'

interface PendingAdjustment {
  mode: 'adjustment'
  input: InventoryAdjustmentInput
  requestId: string
}

interface PendingConsumption {
  mode: 'consumption'
  input: InventoryConsumptionInput
  requestId: string
}

type PendingOperation = PendingAdjustment | PendingConsumption
type MovementMode = 'adjustment' | 'consumption'

function StockOperationConfirmation({
  pending,
  item,
  saving,
  canCancel,
  error,
  onCancel,
  onConfirm,
}: {
  pending: PendingOperation | null
  item: InventoryItem
  saving: boolean
  canCancel: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (pending && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      dialog.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus()
    } else if (!pending && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [pending])

  const quantity = pending?.mode === 'adjustment'
    ? pending.input.quantityChange
    : pending?.input.quantity
  const date = pending?.mode === 'adjustment'
    ? pending.input.adjustedOn
    : pending?.input.consumedOn
  const title = pending?.mode === 'adjustment'
    ? pending.input.reversesAdjustmentId ? 'Append this reversal adjustment?' : 'Record this stock adjustment?'
    : 'Record this stock use?'

  return (
    <dialog
      ref={dialogRef}
      className="inventory-confirm-dialog"
      aria-labelledby="inventory-operation-confirm-title"
      onCancel={(event) => {
        event.preventDefault()
        if (canCancel && !saving) onCancel()
      }}
    >
      {pending && (
        <div className="inventory-dialog-content">
          <span className="inventory-dialog-icon" aria-hidden="true"><Info size={21} /></span>
          <h3 id="inventory-operation-confirm-title">{title}</h3>
          <p>
            This will append a permanent stock movement for <strong>{item.name}</strong>.
            {pending.mode === 'adjustment'
              ? ' Corrections must be recorded as a separate compensating adjustment.'
              : ' Purchases, production, and product sales must be recorded in their own workflows.'}
          </p>
          <dl className="poultry-confirm-summary">
            <div><dt>Quantity change</dt><dd>{quantity !== undefined && quantity > 0 ? '+' : ''}{quantity === undefined ? '' : formatInventoryQuantity(quantity, item.unit)}</dd></div>
            <div><dt>Date</dt><dd>{date ? formatInventoryDate(date) : ''}</dd></div>
            {pending.mode === 'adjustment' && <div><dt>Reason</dt><dd>{pending.input.reason}</dd></div>}
            {pending.mode === 'consumption' && pending.input.animalId && <div><dt>Source</dt><dd>Individual animal</dd></div>}
            {pending.mode === 'consumption' && pending.input.batchId && <div><dt>Source</dt><dd>Poultry batch</dd></div>}
            {pending.mode === 'consumption' && pending.input.notes && <div><dt>Notes</dt><dd>{pending.input.notes}</dd></div>}
          </dl>
          {error && <p className="poultry-dialog-error" role="alert">{error}</p>}
          {!canCancel && !saving && (
            <p className="poultry-dialog-help" role="status">To avoid creating a duplicate movement, retry this exact request. It cannot be canceled until the result is resolved.</p>
          )}
          <div className="poultry-dialog-actions">
            <button className="button button-secondary" type="button" disabled={!canCancel || saving} onClick={onCancel} data-initial-focus>Cancel</button>
            <button className="button button-primary" type="button" disabled={saving} onClick={onConfirm}>
              {saving ? 'Recording…' : canCancel ? 'Record movement' : 'Retry same request'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}

function AdjustmentEditor({
  item,
  reversal,
  demoMode,
  pathPrefix,
  recordAdjustment,
}: {
  item: InventoryItem
  reversal: InventoryMovement | null
  demoMode: boolean
  pathPrefix: string
  recordAdjustment: (
    itemId: string,
    input: InventoryAdjustmentInput,
    requestId: string,
  ) => Promise<string>
}) {
  const navigate = useNavigate()
  const [pending, setPending] = useState<PendingOperation | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [canCancel, setCanCancel] = useState(true)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saving, setSaving] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const schema = useMemo(() => inventoryAdjustmentFormSchema(item.quantityOnHand), [item.quantityOnHand])
  const form = useForm<InventoryAdjustmentFormValues, undefined, InventoryAdjustmentFormData>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      quantityChange: reversal ? String(-reversal.quantityDelta) : '',
      adjustedOn: localDateToday(),
      reason: reversal ? `Reverse adjustment recorded on ${formatInventoryDate(reversal.date)}` : '',
    },
  })
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus } = form
  const invalidFields = [
    ['quantityChange', 'Quantity change'],
    ['adjustedOn', 'Adjustment date'],
    ['reason', 'Reason'],
  ] as const
  const invalid = invalidFields.filter(([field]) => errors[field])

  useEffect(() => setFocus('quantityChange'), [setFocus])
  useEffect(() => {
    if (showErrorSummary) errorSummaryRef.current?.focus()
  }, [showErrorSummary])

  const stage: SubmitHandler<InventoryAdjustmentFormData> = (values) => {
    setSaveError(null)
    setShowErrorSummary(false)
    setCanCancel(true)
    setPending({
      mode: 'adjustment',
      input: {
        quantityChange: values.quantityChange,
        adjustedOn: values.adjustedOn,
        reason: values.reason,
        reversesAdjustmentId: reversal?.id ?? null,
      },
      requestId: window.crypto.randomUUID(),
    })
  }

  const confirm = async () => {
    if (!pending || pending.mode !== 'adjustment' || saving) return
    setSaveError(null)
    setSaving(true)
    setCanCancel(false)
    try {
      await recordAdjustment(item.id, pending.input, pending.requestId)
      navigate(`${pathPrefix}/${item.id}`, { replace: true })
    } catch (cause) {
      setSaveError(getInventoryErrorMessage(cause))
      setCanCancel(!(cause instanceof InventoryOperationOutcomeError && cause.retrySameRequestOnly))
    } finally {
      setSaving(false)
    }
  }

  const cancel = () => {
    if (saving || !canCancel) return
    setPending(null)
    setSaveError(null)
  }

  return (
    <>
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={`${pathPrefix}/${item.id}`}><ArrowLeft size={17} aria-hidden="true" /> Back to item profile</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>{reversal ? 'Reverse stock adjustment' : 'Adjust stock'}</h2>
          <p>{reversal ? 'Append the exact opposite of the original adjustment without changing its history.' : 'Record a verified stock-count discrepancy with a reason.'}</p>
        </div>
      </header>
      <section className="inventory-operation-balance" aria-label="Current inventory balance">
        <span>Current balance</span><strong>{formatInventoryQuantity(item.quantityOnHand, item.unit)}</strong>
      </section>

      {saveError && !pending && <div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>{saveError}</p></div>}
      {showErrorSummary && invalid.length > 0 && (
        <div className="poultry-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before continuing:</strong>
          <ul>{invalid.map(([field, label]) => <li key={field}><a href={`#inventory-${field}`}>{label}: {errors[field]?.message}</a></li>)}</ul>
        </div>
      )}

      <form className="livestock-form" onSubmit={handleSubmit(stage, () => setShowErrorSummary(true))} noValidate>
        <section className="livestock-form-section" aria-labelledby="inventory-adjustment-heading">
          <header><h3 id="inventory-adjustment-heading">Adjustment details</h3><p>Corrections remain in the ledger with the original movement.</p></header>
          <div className="livestock-form-grid">
            <div className="livestock-field">
              <label htmlFor="inventory-quantityChange">Signed quantity change <span aria-hidden="true">*</span></label>
              <input
                id="inventory-quantityChange"
                type="number"
                step="0.001"
                min={reversal ? undefined : `-${item.quantityOnHand}`}
                max="999999999.999"
                inputMode="decimal"
                readOnly={Boolean(reversal)}
                aria-invalid={Boolean(errors.quantityChange)}
                aria-describedby={errors.quantityChange ? 'inventory-quantityChange-error' : 'inventory-quantityChange-help'}
                {...register('quantityChange')}
              />
              {errors.quantityChange
                ? <span className="livestock-field-error" id="inventory-quantityChange-error" role="alert">{errors.quantityChange.message}</span>
                : <span className="livestock-field-help" id="inventory-quantityChange-help">{reversal ? 'The reversal must exactly negate the original amount.' : 'Positive adds to the calculated balance; negative removes from it.'}</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="inventory-adjustedOn">Adjustment date <span aria-hidden="true">*</span></label>
              <input id="inventory-adjustedOn" type="date" aria-invalid={Boolean(errors.adjustedOn)} aria-describedby={errors.adjustedOn ? 'inventory-adjustedOn-error' : undefined} {...register('adjustedOn')} />
              {errors.adjustedOn && <span className="livestock-field-error" id="inventory-adjustedOn-error" role="alert">{errors.adjustedOn.message}</span>}
            </div>
            <div className="livestock-field inventory-field-wide">
              <label htmlFor="inventory-reason">Reason <span aria-hidden="true">*</span></label>
              <textarea id="inventory-reason" rows={3} aria-invalid={Boolean(errors.reason)} aria-describedby={errors.reason ? 'inventory-reason-error' : 'inventory-reason-help'} {...register('reason')} />
              {errors.reason
                ? <span className="livestock-field-error" id="inventory-reason-error" role="alert">{errors.reason.message}</span>
                : <span className="livestock-field-help" id="inventory-reason-help">Explain the verified discrepancy or why the original adjustment is being reversed.</span>}
            </div>
          </div>
        </section>
        <div className="livestock-form-note inventory-form-note" role="note">
          <Info size={19} aria-hidden="true" />
          <p>Do not use a stock adjustment instead of recording a purchase receipt, production, or normal consumption. Those source records update the same derived balance.</p>
        </div>
        <footer className="livestock-form-actions">
          <Link className="button button-secondary" to={`${pathPrefix}/${item.id}`}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={isSubmitting || Boolean(pending)}>
            <Save size={17} aria-hidden="true" /> Review adjustment
          </button>
        </footer>
      </form>

      <StockOperationConfirmation pending={pending} item={item} saving={saving} canCancel={canCancel} error={saveError} onCancel={cancel} onConfirm={() => void confirm()} />
    </>
  )
}

function ConsumptionEditor({
  item,
  sources,
  demoMode,
  pathPrefix,
  recordConsumption,
}: {
  item: InventoryItem
  sources: { animals: InventorySourceOption[]; batches: InventorySourceOption[] }
  demoMode: boolean
  pathPrefix: string
  recordConsumption: (
    itemId: string,
    input: InventoryConsumptionInput,
    requestId: string,
  ) => Promise<string>
}) {
  const navigate = useNavigate()
  const [pending, setPending] = useState<PendingOperation | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [canCancel, setCanCancel] = useState(true)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saving, setSaving] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const schema = useMemo(
    () => inventoryConsumptionFormSchema(item.quantityOnHand, item.category),
    [item.category, item.quantityOnHand],
  )
  const form = useForm<InventoryConsumptionFormValues, undefined, InventoryConsumptionFormData>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      quantity: '',
      consumedOn: localDateToday(),
      sourceType: 'none',
      animalId: '',
      batchId: '',
      notes: '',
    },
  })
  const { register, handleSubmit, formState: { errors, isSubmitting }, setFocus, setValue, watch } = form
  const sourceType = watch('sourceType')
  const invalidFields = [
    ['quantity', 'Quantity'],
    ['consumedOn', 'Consumption date'],
    ['animalId', 'Animal'],
    ['batchId', 'Source'],
  ] as const
  const invalid = invalidFields.filter(([field]) => errors[field])
  const sourceOptions = sourceType === 'animal' ? sources.animals : sources.batches

  useEffect(() => setFocus('quantity'), [setFocus])
  useEffect(() => {
    if (showErrorSummary) errorSummaryRef.current?.focus()
  }, [showErrorSummary])

  const changeSourceType = (next: 'none' | 'animal' | 'batch') => {
    setValue('sourceType', next, { shouldDirty: true, shouldValidate: true })
    setValue('animalId', '', { shouldDirty: true, shouldValidate: true })
    setValue('batchId', '', { shouldDirty: true, shouldValidate: true })
  }

  const stage: SubmitHandler<InventoryConsumptionFormData> = (values) => {
    setSaveError(null)
    setShowErrorSummary(false)
    setCanCancel(true)
    setPending({
      mode: 'consumption',
      input: {
        quantity: values.quantity,
        consumedOn: values.consumedOn,
        animalId: values.animalId || null,
        batchId: values.batchId || null,
        notes: values.notes,
      },
      requestId: window.crypto.randomUUID(),
    })
  }

  const confirm = async () => {
    if (!pending || pending.mode !== 'consumption' || saving) return
    setSaveError(null)
    setSaving(true)
    setCanCancel(false)
    try {
      await recordConsumption(item.id, pending.input, pending.requestId)
      navigate(`${pathPrefix}/${item.id}`, { replace: true })
    } catch (cause) {
      setSaveError(getInventoryErrorMessage(cause))
      setCanCancel(!(cause instanceof InventoryOperationOutcomeError && cause.retrySameRequestOnly))
    } finally {
      setSaving(false)
    }
  }

  const cancel = () => {
    if (saving || !canCancel) return
    setPending(null)
    setSaveError(null)
  }

  return (
    <>
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={`${pathPrefix}/${item.id}`}><ArrowLeft size={17} aria-hidden="true" /> Back to item profile</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>Record stock use</h2>
          <p>Record a positive quantity in the item’s base unit. The database checks availability atomically.</p>
        </div>
      </header>
      <section className="inventory-operation-balance" aria-label="Current inventory balance">
        <span>Available balance</span><strong>{formatInventoryQuantity(item.quantityOnHand, item.unit)}</strong>
      </section>

      {saveError && !pending && <div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>{saveError}</p></div>}
      {showErrorSummary && invalid.length > 0 && (
        <div className="poultry-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before continuing:</strong>
          <ul>{invalid.map(([field, label]) => <li key={field}><a href={`#inventory-${field}`}>{label}: {errors[field]?.message}</a></li>)}</ul>
        </div>
      )}

      <form className="livestock-form" onSubmit={handleSubmit(stage, () => setShowErrorSummary(true))} noValidate>
        <section className="livestock-form-section" aria-labelledby="inventory-consumption-heading">
          <header><h3 id="inventory-consumption-heading">Consumption details</h3><p>Choose an optional source to link this use to an animal or poultry batch.</p></header>
          <div className="livestock-form-grid">
            <div className="livestock-field">
              <label htmlFor="inventory-quantity">Quantity used <span aria-hidden="true">*</span></label>
              <input
                id="inventory-quantity"
                type="number"
                min="0.001"
                max={item.quantityOnHand}
                step="0.001"
                inputMode="decimal"
                aria-invalid={Boolean(errors.quantity)}
                aria-describedby={errors.quantity ? 'inventory-quantity-error' : 'inventory-quantity-help'}
                {...register('quantity')}
              />
              {errors.quantity
                ? <span className="livestock-field-error" id="inventory-quantity-error" role="alert">{errors.quantity.message}</span>
                : <span className="livestock-field-help" id="inventory-quantity-help">Up to three decimal places; maximum {formatInventoryQuantity(item.quantityOnHand, item.unit)}.</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="inventory-consumedOn">Consumption date <span aria-hidden="true">*</span></label>
              <input id="inventory-consumedOn" type="date" aria-invalid={Boolean(errors.consumedOn)} aria-describedby={errors.consumedOn ? 'inventory-consumedOn-error' : undefined} {...register('consumedOn')} />
              {errors.consumedOn && <span className="livestock-field-error" id="inventory-consumedOn-error" role="alert">{errors.consumedOn.message}</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="inventory-sourceType">Linked source</label>
              <select
                id="inventory-sourceType"
                {...register('sourceType', {
                  onChange: (event) => changeSourceType(event.target.value as 'none' | 'animal' | 'batch'),
                })}
                aria-invalid={Boolean(errors.sourceType)}
                aria-describedby={errors.sourceType ? 'inventory-sourceType-error' : undefined}
              >
                <option value="none">No linked source</option>
                {sources.animals.length > 0 && <option value="animal">Individual animal</option>}
                {sources.batches.length > 0 && <option value="batch">Poultry batch</option>}
              </select>
              {errors.sourceType
                ? <span className="livestock-field-error" id="inventory-sourceType-error" role="alert">{errors.sourceType.message}</span>
                : <span className="livestock-field-help">Optional. Leave unlinked for farm-wide use.</span>}
            </div>
            {sourceType !== 'none' && (
              <div className="livestock-field">
                <label htmlFor="inventory-sourceId">{sourceType === 'animal' ? 'Animal' : 'Poultry batch'} <span aria-hidden="true">*</span></label>
                <select
                  id="inventory-sourceId"
                  {...register(sourceType === 'animal' ? 'animalId' : 'batchId')}
                  aria-invalid={Boolean(sourceType === 'animal' ? errors.animalId : errors.batchId)}
                  aria-describedby={Boolean(sourceType === 'animal' ? errors.animalId : errors.batchId) ? 'inventory-sourceId-error' : undefined}
                >
                  <option value="">Choose {sourceType === 'animal' ? 'animal' : 'batch'}</option>
                  {sourceOptions.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
                </select>
                {Boolean(sourceType === 'animal' ? errors.animalId : errors.batchId) && (
                  <span className="livestock-field-error" id="inventory-sourceId-error" role="alert">
                    {sourceType === 'animal' ? errors.animalId?.message : errors.batchId?.message}
                  </span>
                )}
              </div>
            )}
            <div className="livestock-field inventory-field-wide">
              <label htmlFor="inventory-notes">Notes</label>
              <textarea id="inventory-notes" rows={3} {...register('notes')} />
              <span className="livestock-field-help">Optional context for this stock use.</span>
            </div>
          </div>
        </section>
        <div className="livestock-form-note inventory-form-note" role="note">
          <Info size={19} aria-hidden="true" />
          <p>Medicine stock is recorded from its treatment or vaccination workflow. Purchase receipts and product sales are recorded separately and already affect this balance.</p>
        </div>
        <footer className="livestock-form-actions">
          <Link className="button button-secondary" to={`${pathPrefix}/${item.id}`}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={isSubmitting || Boolean(pending)}>
            <Save size={17} aria-hidden="true" /> Review stock use
          </button>
        </footer>
      </form>

      <StockOperationConfirmation pending={pending} item={item} saving={saving} canCancel={canCancel} error={saveError} onCancel={cancel} onConfirm={() => void confirm()} />
    </>
  )
}

export function InventoryMovementFormPage({ mode }: { mode: MovementMode }) {
  const { itemId } = useParams()
  const [searchParams] = useSearchParams()
  const reversalId = mode === 'adjustment' ? searchParams.get('reverses') : null
  const {
    items,
    status,
    refresh,
    demoMode,
    pathPrefix,
    getHistory,
    getConsumptionSources,
    recordAdjustment,
    recordConsumption,
  } = useInventory()
  const item = itemId ? items.find((record) => record.id === itemId) : undefined
  const [reversal, setReversal] = useState<InventoryMovement | null>(null)
  const [reversalStatus, setReversalStatus] = useState<'loading' | 'ready' | 'error'>(reversalId ? 'loading' : 'ready')
  const [reversalError, setReversalError] = useState<string | null>(null)
  const [sources, setSources] = useState<{ animals: InventorySourceOption[]; batches: InventorySourceOption[] } | null>(null)
  const [sourceStatus, setSourceStatus] = useState<'loading' | 'ready' | 'error'>('ready')
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    if (!reversalId || !itemId || status !== 'ready') return
    let active = true
    setReversalStatus('loading')
    setReversalError(null)
    void getHistory(itemId)
      .then((history) => {
        if (!active) return
        const target = history.movements.find((movement) => movement.id === reversalId)
        const alreadyReversed = history.movements.some((movement) => movement.reversesAdjustmentId === reversalId)
        if (!target || target.type !== 'adjustment' || target.reversesAdjustmentId || alreadyReversed) {
          setReversalError('That adjustment cannot be reversed. It may not exist, may not be an adjustment, or may already have a reversal.')
          setReversalStatus('error')
          return
        }
        setReversal(target)
        setReversalStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setReversalError(getInventoryErrorMessage(cause))
        setReversalStatus('error')
      })
    return () => {
      active = false
    }
  }, [getHistory, itemId, reversalId, retryKey, status])

  useEffect(() => {
    if (
      mode !== 'consumption'
      || !item
      || !item.isActive
      || item.category === 'medicine'
      || item.quantityOnHand <= 0
      || status !== 'ready'
    ) return
    let active = true
    setSourceStatus('loading')
    setSourceError(null)
    void getConsumptionSources()
      .then((records) => {
        if (!active) return
        setSources(records)
        setSourceStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setSourceError(getInventoryErrorMessage(cause))
        setSourceStatus('error')
      })
    return () => {
      active = false
    }
  }, [getConsumptionSources, item, mode, retryKey, status])

  if (
    status === 'loading'
    || (item && reversalId && reversalStatus === 'loading')
    || (item && mode === 'consumption' && sourceStatus === 'loading')
  ) {
    return <div className="inventory-page livestock-page"><div className="livestock-loading" aria-label="Loading inventory operation"><span className="livestock-skeleton livestock-skeleton-wide" /><span className="livestock-skeleton" /></div></div>
  }
  if (status === 'error') {
    return <div className="inventory-page livestock-page"><div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>Inventory could not be loaded.</p><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div></div>
  }
  if (!item || !itemId) {
    return <div className="inventory-page livestock-page"><div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>This inventory item could not be found.</p><Link className="button button-secondary" to={pathPrefix}>Back to inventory</Link></div></div>
  }
  if (!item.isActive) {
    return <BlockedOperation item={item} pathPrefix={pathPrefix} message="Retired items cannot be used for new stock operations." />
  }
  if (mode === 'consumption' && item.category === 'medicine') {
    return <BlockedOperation item={item} pathPrefix={pathPrefix} message="Medicine use must be recorded with a treatment or vaccination. This module does not create standalone medicine consumption." />
  }
  if (mode === 'consumption' && item.quantityOnHand <= 0) {
    return <BlockedOperation item={item} pathPrefix={pathPrefix} message="There is no available stock to consume." />
  }
  if (reversalStatus === 'error') {
    return (
      <div className="inventory-page livestock-page">
        <Link className="livestock-back-link" to={`${pathPrefix}/${item.id}`}><ArrowLeft size={17} aria-hidden="true" /> Back to item profile</Link>
        <div className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Adjustment reversal unavailable</h3><p>{reversalError}</p></div>
          <button className="button button-secondary" type="button" onClick={() => { setReversalStatus('loading'); setRetryKey((key) => key + 1) }}>Try again</button>
        </div>
      </div>
    )
  }
  if (mode === 'consumption' && sourceStatus === 'error') {
    return (
      <div className="inventory-page livestock-page">
        <Link className="livestock-back-link" to={`${pathPrefix}/${item.id}`}><ArrowLeft size={17} aria-hidden="true" /> Back to item profile</Link>
        <div className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Consumption sources could not be loaded</h3><p>{sourceError}</p></div>
          <button className="button button-secondary" type="button" onClick={() => { setSourceStatus('loading'); setRetryKey((key) => key + 1) }}>Try again</button>
        </div>
      </div>
    )
  }

  return (
    <div className="inventory-page livestock-page">
      {mode === 'adjustment'
        ? <AdjustmentEditor item={item} reversal={reversal} demoMode={demoMode} pathPrefix={pathPrefix} recordAdjustment={recordAdjustment} />
        : <ConsumptionEditor item={item} sources={sources ?? { animals: [], batches: [] }} demoMode={demoMode} pathPrefix={pathPrefix} recordConsumption={recordConsumption} />}
    </div>
  )
}

function BlockedOperation({
  item,
  pathPrefix,
  message,
}: {
  item: InventoryItem
  pathPrefix: string
  message: string
}) {
  return (
    <div className="inventory-page livestock-page">
      <Link className="livestock-back-link" to={`${pathPrefix}/${item.id}`}><ArrowLeft size={17} aria-hidden="true" /> Back to item profile</Link>
      <section className="livestock-error" role="status">
        <Info size={20} aria-hidden="true" />
        <div><h3>Stock operation unavailable</h3><p>{message}</p></div>
      </section>
    </div>
  )
}
