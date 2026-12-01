import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, CircleAlert, PackagePlus, Plus, Trash2 } from 'lucide-react'
import { useFieldArray, useForm, useWatch, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { PurchasesOperationOutcomeError, getPurchasesErrorMessage } from './data/purchasesApi'
import { usePurchases } from './PurchasesProvider'
import {
  getPurchaseInput,
  purchaseFormSchema,
  type PurchaseFormData,
  type PurchaseFormValues,
} from './model/purchaseFormSchema'
import type { PurchaseInput, PurchaseLineInput } from './model/purchaseTypes'
import {
  calculatePurchaseLineTotal,
  calculatePurchaseTotal,
  formatPurchaseDate,
  formatPurchaseMoney,
  isPurchaseTotalWithinDatabaseLimit,
} from './purchaseUtils'

function localDateToday() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function emptyLine(): PurchaseLineInput {
  return { itemId: '', quantity: '1', unitCost: '0' }
}

function lineTotal(line: PurchaseLineInput) {
  try {
    return calculatePurchaseLineTotal(line.quantity, line.unitCost)
  } catch {
    return null
  }
}

export function PurchaseFormPage() {
  const { options, demoMode, pathPrefix, createPurchase } = usePurchases()
  const { farm } = useFarm()
  const navigate = useNavigate()
  const form = useForm<PurchaseFormValues, undefined, PurchaseFormData>({
    resolver: zodResolver(purchaseFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      supplierId: '',
      purchasedOn: localDateToday(),
      reference: '',
      notes: '',
      lines: [emptyLine()],
    },
  })
  const { control, register, handleSubmit, setError, clearErrors, setFocus, formState: { errors } } = form
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const watchedLines = useWatch({ control, name: 'lines' }) ?? []
  const watchedTotal = useMemo(() => {
    try {
      return calculatePurchaseTotal(watchedLines)
    } catch {
      return null
    }
  }, [watchedLines])
  const [reviewInput, setReviewInput] = useState<PurchaseInput | null>(null)
  const [showReview, setShowReview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [retrySameRequestOnly, setRetrySameRequestOnly] = useState(false)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const requestId = useRef('')
  const requestSignature = useRef('')
  const currencyCode = farm?.currencyCode ?? 'UGX'

  const invalidFields = [
    errors.supplierId ? ['purchase-supplier', 'Supplier', errors.supplierId.message] : null,
    errors.purchasedOn ? ['purchase-date', 'Purchase date', errors.purchasedOn.message] : null,
    errors.reference ? ['purchase-reference', 'Reference', errors.reference.message] : null,
    errors.notes ? ['purchase-notes', 'Notes', errors.notes.message] : null,
    ...(Array.isArray(errors.lines) ? errors.lines.flatMap((lineError, index) => {
      if (!lineError) return []
      return [
        lineError.itemId ? [`purchase-line-${index}-item`, `Line ${index + 1} inventory item`, lineError.itemId.message] : null,
        lineError.quantity ? [`purchase-line-${index}-quantity`, `Line ${index + 1} quantity`, lineError.quantity.message] : null,
        lineError.unitCost ? [`purchase-line-${index}-cost`, `Line ${index + 1} unit cost`, lineError.unitCost.message] : null,
      ].filter((field): field is [string, string, string] => Boolean(field))
    }) : []),
  ].filter((field): field is [string, string, string] => Boolean(field))

  useEffect(() => setFocus('purchasedOn'), [setFocus])
  useEffect(() => {
    if (showErrorSummary) errorSummaryRef.current?.focus()
  }, [showErrorSummary])
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (showReview) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal()
        else dialog.setAttribute('open', '')
      }
      dialog.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus()
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [showReview])

  const openReview: SubmitHandler<PurchaseFormData> = (values) => {
    clearErrors('root')
    setSaveError(null)
    setRetrySameRequestOnly(false)
    const input = getPurchaseInput(values)
    const itemIds = new Set(options.items.map((item) => item.id))
    input.lines.forEach((line, index) => {
      if (!itemIds.has(line.itemId)) {
        setError(`lines.${index}.itemId`, {
          type: 'validate',
          message: 'Choose an active inventory item from this farm.',
        })
      }
    })
    if (input.lines.some((line) => !itemIds.has(line.itemId))) {
      setShowErrorSummary(true)
      return
    }
    const total = calculatePurchaseTotal(input.lines)
    if (!isPurchaseTotalWithinDatabaseLimit(total)) {
      setError('root', { type: 'validate', message: 'The purchase total exceeds the supported whole-unit currency range.' })
      setShowErrorSummary(true)
      return
    }
    setShowErrorSummary(false)
    setReviewInput(input)
    setShowReview(true)
  }

  const confirmPurchase = async () => {
    if (!reviewInput || saving) return
    const signature = JSON.stringify(reviewInput)
    if (requestSignature.current !== signature) {
      requestSignature.current = signature
      requestId.current = window.crypto.randomUUID()
    }
    setSaving(true)
    setSaveError(null)
    try {
      const savedId = await createPurchase(reviewInput, requestId.current)
      navigate(`${pathPrefix}/${savedId}`, { replace: true })
    } catch (cause) {
      setSaveError(getPurchasesErrorMessage(cause))
      setRetrySameRequestOnly(cause instanceof PurchasesOperationOutcomeError && cause.retrySameRequestOnly)
    } finally {
      setSaving(false)
    }
  }

  const supplierName = reviewInput?.supplierId
    ? options.suppliers.find((supplier) => supplier.id === reviewInput.supplierId)?.name ?? 'Selected supplier'
    : 'Walk-in / unregistered supplier'

  return (
    <div className="sales-page purchases-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local browser preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to purchases</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>Record a purchase</h2>
          <p>Add the items received and review the document before it is posted. Posted purchase records are read-only.</p>
        </div>
      </header>

      {invalidFields.length > 0 && showErrorSummary && (
        <div className="poultry-error-summary sales-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before continuing:</strong>
          <ul>{invalidFields.map(([id, label, message]) => <li key={id}><a href={`#${id}`}>{label}: {message}</a></li>)}</ul>
        </div>
      )}
      {errors.root?.message && (
        <div className="livestock-error sales-inline-error" role="alert"><CircleAlert size={18} aria-hidden="true" /><p>{errors.root.message}</p></div>
      )}

      <form className="livestock-form sales-form" noValidate onSubmit={handleSubmit(openReview, () => setShowErrorSummary(true))}>
        <section className="livestock-form-section">
          <header><h3>Purchase details</h3><p>Supplier details are optional for walk-in or unregistered suppliers.</p></header>
          <div className="livestock-form-grid sales-detail-grid">
            <div className="livestock-field">
              <label htmlFor="purchase-supplier">Supplier <span className="sales-optional">(optional)</span></label>
              <select id="purchase-supplier" aria-invalid={Boolean(errors.supplierId)} aria-describedby={errors.supplierId ? 'purchase-supplier-error' : 'purchase-supplier-help'} {...register('supplierId')}>
                <option value="">Walk-in / unregistered supplier</option>
                {options.suppliers.map((supplier) => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}
              </select>
              <span id="purchase-supplier-help" className="livestock-field-help">Choose a saved supplier or leave blank for a walk-in purchase.</span>
              {errors.supplierId && <span id="purchase-supplier-error" className="livestock-field-error" role="alert">{errors.supplierId.message}</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="purchase-date">Purchase date <span className="sales-required">(required)</span></label>
              <input id="purchase-date" type="date" aria-invalid={Boolean(errors.purchasedOn)} aria-describedby={errors.purchasedOn ? 'purchase-date-error' : undefined} {...register('purchasedOn')} />
              {errors.purchasedOn && <span id="purchase-date-error" className="livestock-field-error" role="alert">{errors.purchasedOn.message}</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="purchase-reference">Reference <span className="sales-optional">(optional)</span></label>
              <input id="purchase-reference" type="text" autoComplete="off" aria-invalid={Boolean(errors.reference)} aria-describedby={errors.reference ? 'purchase-reference-error' : undefined} {...register('reference')} />
              {errors.reference && <span id="purchase-reference-error" className="livestock-field-error" role="alert">{errors.reference.message}</span>}
            </div>
            <div className="livestock-field sales-field-wide">
              <label htmlFor="purchase-notes">Notes <span className="sales-optional">(optional)</span></label>
              <textarea id="purchase-notes" rows={3} aria-invalid={Boolean(errors.notes)} aria-describedby={errors.notes ? 'purchase-notes-error' : undefined} {...register('notes')} />
              {errors.notes && <span id="purchase-notes-error" className="livestock-field-error" role="alert">{errors.notes.message}</span>}
            </div>
          </div>
        </section>

        <section className="livestock-form-section sales-lines-section">
          <header className="sales-lines-heading">
            <div><h3>Inventory lines</h3><p>Record the received quantity and whole-unit cost for each inventory item.</p></div>
            <button className="button button-secondary sales-add-line" type="button" onClick={() => append(emptyLine())}>
              <Plus size={17} aria-hidden="true" /> Add line
            </button>
          </header>

          <div className="sales-line-list">
            {fields.map((field, index) => {
              const currentLine = watchedLines[index] ?? field
              const item = options.items.find((option) => option.id === currentLine.itemId)
              const itemError = errors.lines?.[index]?.itemId
              const quantityError = errors.lines?.[index]?.quantity
              const costError = errors.lines?.[index]?.unitCost
              const itemField = `purchase-line-${index}-item`
              const quantityField = `purchase-line-${index}-quantity`
              const costField = `purchase-line-${index}-cost`
              const total = lineTotal(currentLine)
              return (
                <article className="sales-line" key={field.id}>
                  <div className="sales-line-top">
                    <strong>Line {index + 1}</strong>
                    <button className="sales-remove-line" type="button" aria-label={`Remove purchase line ${index + 1}`} disabled={fields.length === 1} onClick={() => remove(index)}>
                      <Trash2 size={16} aria-hidden="true" /><span>Remove</span>
                    </button>
                  </div>
                  <div className="sales-line-fields">
                    <div className="livestock-field">
                      <label htmlFor={itemField}>Inventory item</label>
                      <select id={itemField} aria-label={`Inventory item for line ${index + 1}`} aria-invalid={Boolean(itemError)} aria-describedby={itemError ? `${itemField}-error` : `${itemField}-help`} {...register(`lines.${index}.itemId`)}>
                        <option value="">{options.items.length ? 'Choose an inventory item' : 'No active inventory items'}</option>
                        {options.items.map((option) => <option key={option.id} value={option.id}>{option.name} · {option.unit}</option>)}
                      </select>
                      <span id={`${itemField}-help`} className="livestock-field-help">Only active items in this farm are available.</span>
                      {itemError && <span id={`${itemField}-error`} className="livestock-field-error" role="alert">{itemError.message}</span>}
                      {item && <span className="sales-source-availability">Base unit: {item.unit}</span>}
                    </div>
                    <div className="livestock-field">
                      <label htmlFor={quantityField}>Quantity received</label>
                      <input id={quantityField} type="text" inputMode="decimal" autoComplete="off" aria-invalid={Boolean(quantityError)} aria-describedby={quantityError ? `${quantityField}-error` : undefined} {...register(`lines.${index}.quantity`)} />
                      {quantityError && <span id={`${quantityField}-error`} className="livestock-field-error" role="alert">{quantityError.message}</span>}
                    </div>
                    <div className="livestock-field">
                      <label htmlFor={costField}>Unit cost ({currencyCode})</label>
                      <input id={costField} type="text" inputMode="numeric" autoComplete="off" aria-invalid={Boolean(costError)} aria-describedby={costError ? `${costField}-error` : `purchase-cost-help-${index}`} {...register(`lines.${index}.unitCost`)} />
                      <span id={`purchase-cost-help-${index}`} className="livestock-field-help">Use whole currency units only; no decimals.</span>
                      {costError && <span id={`${costField}-error`} className="livestock-field-error" role="alert">{costError.message}</span>}
                    </div>
                    <div className="sales-line-total">
                      <span>Estimated line total</span>
                      <strong>{total === null ? '—' : formatPurchaseMoney(total, currencyCode)}</strong>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>

          {options.items.length === 0 && (
            <div className="sales-source-note" role="note">
              <CircleAlert size={17} aria-hidden="true" />
              <p>No active inventory items are available. Add an item in <Link to={pathPrefix.startsWith('/dashboard-demo') ? '/dashboard-demo/inventory/new' : '/inventory/new'}>Inventory</Link> before recording a purchase.</p>
            </div>
          )}

          <div className="sales-estimate">
            <span>Estimated purchase total</span>
            <strong>{watchedTotal === null ? '—' : formatPurchaseMoney(watchedTotal, currencyCode)}</strong>
            <small>Each line is rounded to a whole currency unit before totals are added. The posted total comes from the database.</small>
          </div>
        </section>

        <footer className="livestock-form-actions">
          <Link className="button button-secondary" to={pathPrefix}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={!options.items.length}>Review purchase</button>
        </footer>
      </form>

      <dialog
        ref={dialogRef}
        className="sales-confirm-dialog inventory-confirm-dialog"
        aria-labelledby="purchase-review-title"
        onClose={() => setShowReview(false)}
        onCancel={(event) => {
          if (saving || retrySameRequestOnly) event.preventDefault()
          else setShowReview(false)
        }}
      >
        {reviewInput && (
          <div className="inventory-dialog-content">
            <span className="inventory-dialog-icon"><PackagePlus size={21} aria-hidden="true" /></span>
            <h3 id="purchase-review-title">Review purchase</h3>
            <p>Confirm the inventory receipt and supplier details before posting.</p>
            <dl className="poultry-confirm-summary">
              <div><dt>Supplier</dt><dd>{supplierName}</dd></div>
              <div><dt>Purchase date</dt><dd>{formatPurchaseDate(reviewInput.purchasedOn)}</dd></div>
              {reviewInput.reference && <div><dt>Reference</dt><dd>{reviewInput.reference}</dd></div>}
              <div><dt>Lines</dt><dd>{reviewInput.lines.length}</dd></div>
              <div><dt>Estimated total</dt><dd>{formatPurchaseMoney(calculatePurchaseTotal(reviewInput.lines), currencyCode)}</dd></div>
            </dl>
            <p className="sales-confirm-note">Posting increases inventory through the atomic purchase workflow. Posted purchase lines cannot be edited or deleted.</p>
            {saveError && <p className="poultry-dialog-error" role="alert">{saveError}</p>}
            <div className="poultry-dialog-actions">
              {!retrySameRequestOnly && <button className="button button-secondary" type="button" disabled={saving} onClick={() => setShowReview(false)}>Edit purchase</button>}
              <button className="button button-primary" type="button" data-initial-focus disabled={saving} onClick={confirmPurchase}>
                {saving ? 'Posting purchase…' : retrySameRequestOnly ? 'Retry same purchase' : 'Confirm and post'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}
