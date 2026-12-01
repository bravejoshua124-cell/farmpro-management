import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, CircleAlert, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { useFieldArray, useForm, useWatch, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { SalesOperationOutcomeError, getSalesErrorMessage } from './data/salesApi'
import { useSales } from './SalesProvider'
import {
  getSaleInput,
  saleFormSchema,
  type SaleFormData,
  type SaleFormValues,
} from './model/salesFormSchema'
import type { SaleInput, SaleLineInput, SaleSourceType } from './model/salesTypes'
import {
  calculateSaleLineTotal,
  calculateSaleTotal,
  formatSaleDate,
  formatSaleMoney,
  getSaleSourceOptions,
  isSaleTotalWithinDatabaseLimit,
  validateSaleSourceAvailability,
} from './salesUtils'

const sourceLabels: Record<SaleSourceType, string> = {
  product: 'Inventory product',
  animal: 'Individual animal',
  batch: 'Poultry batch',
}

function localDateToday() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function emptyLine(): SaleLineInput {
  return { sourceType: 'product', sourceId: '', quantity: '1', unitPrice: '0' }
}

function lineTotal(line: SaleLineInput) {
  try {
    return calculateSaleLineTotal(line.quantity, line.unitPrice)
  } catch {
    return null
  }
}

export function SaleFormPage() {
  const { options, demoMode, pathPrefix, createSale } = useSales()
  const { farm } = useFarm()
  const navigate = useNavigate()
  const form = useForm<SaleFormValues, undefined, SaleFormData>({
    resolver: zodResolver(saleFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      customerId: '',
      soldOn: localDateToday(),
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
      return calculateSaleTotal(watchedLines)
    } catch {
      return null
    }
  }, [watchedLines])
  const [reviewInput, setReviewInput] = useState<SaleInput | null>(null)
  const [showReview, setShowReview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [retrySameRequestOnly, setRetrySameRequestOnly] = useState(false)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const requestId = useRef('')
  const requestSignature = useRef('')

  const invalidFields = [
    errors.customerId ? ['sale-customer', 'Customer', errors.customerId.message] : null,
    errors.soldOn ? ['sale-date', 'Sale date', errors.soldOn.message] : null,
    errors.reference ? ['sale-reference', 'Reference', errors.reference.message] : null,
    errors.notes ? ['sale-notes', 'Notes', errors.notes.message] : null,
    ...(Array.isArray(errors.lines) ? errors.lines.flatMap((lineError, index) => {
      if (!lineError) return []
      return [
        lineError.sourceType ? [`sale-line-${index}-type`, `Line ${index + 1} source type`, lineError.sourceType.message] : null,
        lineError.sourceId ? [`sale-line-${index}-source`, `Line ${index + 1} source`, lineError.sourceId.message] : null,
        lineError.quantity ? [`sale-line-${index}-quantity`, `Line ${index + 1} quantity`, lineError.quantity.message] : null,
        lineError.unitPrice ? [`sale-line-${index}-price`, `Line ${index + 1} unit price`, lineError.unitPrice.message] : null,
      ].filter((field): field is [string, string, string] => Boolean(field))
    }) : []),
  ].filter((field): field is [string, string, string] => Boolean(field))

  useEffect(() => setFocus('soldOn'), [setFocus])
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

  const openReview: SubmitHandler<SaleFormData> = (values) => {
    clearErrors('root')
    setSaveError(null)
    setRetrySameRequestOnly(false)
    const input = getSaleInput(values)
    const sourceErrors = validateSaleSourceAvailability(input.lines, options)
    for (const [index, message] of sourceErrors) {
      setError(`lines.${index}.sourceId`, { type: 'validate', message })
    }
    if (sourceErrors.size) {
      setShowErrorSummary(true)
      return
    }
    const total = calculateSaleTotal(input.lines)
    if (!isSaleTotalWithinDatabaseLimit(total)) {
      setError('root', { type: 'validate', message: 'The sale total exceeds the supported whole-unit currency range.' })
      setShowErrorSummary(true)
      return
    }
    setShowErrorSummary(false)
    setReviewInput(input)
    setShowReview(true)
  }

  const confirmSale = async () => {
    if (!reviewInput || saving) return
    const signature = JSON.stringify(reviewInput)
    if (requestSignature.current !== signature) {
      requestSignature.current = signature
      requestId.current = window.crypto.randomUUID()
    }
    setSaving(true)
    setSaveError(null)
    try {
      const savedId = await createSale(reviewInput, requestId.current)
      navigate(`${pathPrefix}/${savedId}`, { replace: true })
    } catch (cause) {
      setSaveError(getSalesErrorMessage(cause))
      setRetrySameRequestOnly(cause instanceof SalesOperationOutcomeError && cause.retrySameRequestOnly)
    } finally {
      setSaving(false)
    }
  }

  const customerName = reviewInput?.customerId
    ? options.customers.find((customer) => customer.id === reviewInput.customerId)?.name ?? 'Selected customer'
    : 'Walk-in'
  const currencyCode = farm?.currencyCode ?? 'UGX'
  const sourceLinks = pathPrefix.startsWith('/dashboard-demo')
    ? ['/dashboard-demo/inventory', '/dashboard-demo/livestock', '/dashboard-demo/poultry']
    : ['/inventory', '/livestock', '/poultry']

  return (
    <div className="sales-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Changes stay in this local browser preview and are never sent to Supabase.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to sales</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>Record a sale</h2>
          <p>Add the items sold and review the document before it is posted. Once posted, sales are read-only.</p>
        </div>
      </header>

      {invalidFields.length > 0 && showErrorSummary && (
        <div className="poultry-error-summary sales-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
          <strong>Review these fields before continuing:</strong>
          <ul>
            {invalidFields.map(([id, label, message]) => (
              <li key={id}><a href={`#${id}`}>{label}: {message}</a></li>
            ))}
          </ul>
        </div>
      )}
      {errors.root?.message && (
        <div className="livestock-error sales-inline-error" role="alert"><CircleAlert size={18} aria-hidden="true" /><p>{errors.root.message}</p></div>
      )}

      <form className="livestock-form sales-form" noValidate onSubmit={handleSubmit(openReview, () => setShowErrorSummary(true))}>
        <section className="livestock-form-section">
          <header><h3>Sale details</h3><p>Customer details are optional for walk-in sales.</p></header>
          <div className="livestock-form-grid sales-detail-grid">
            <div className="livestock-field">
              <label htmlFor="sale-customer">Customer</label>
              <select id="sale-customer" aria-invalid={Boolean(errors.customerId)} aria-describedby={errors.customerId ? 'sale-customer-error' : undefined} {...register('customerId')}>
                <option value="">Walk-in customer</option>
                {options.customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}
              </select>
              {errors.customerId && <span id="sale-customer-error" className="livestock-field-error" role="alert">{errors.customerId.message}</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="sale-date">Sale date <span className="sales-required">(required)</span></label>
              <input id="sale-date" type="date" aria-invalid={Boolean(errors.soldOn)} aria-describedby={errors.soldOn ? 'sale-date-error' : undefined} {...register('soldOn')} />
              {errors.soldOn && <span id="sale-date-error" className="livestock-field-error" role="alert">{errors.soldOn.message}</span>}
            </div>
            <div className="livestock-field">
              <label htmlFor="sale-reference">Reference <span className="sales-optional">(optional)</span></label>
              <input id="sale-reference" type="text" autoComplete="off" aria-invalid={Boolean(errors.reference)} aria-describedby={errors.reference ? 'sale-reference-error' : undefined} {...register('reference')} />
              {errors.reference && <span id="sale-reference-error" className="livestock-field-error" role="alert">{errors.reference.message}</span>}
            </div>
            <div className="livestock-field sales-field-wide">
              <label htmlFor="sale-notes">Notes <span className="sales-optional">(optional)</span></label>
              <textarea id="sale-notes" rows={3} aria-invalid={Boolean(errors.notes)} aria-describedby={errors.notes ? 'sale-notes-error' : undefined} {...register('notes')} />
              {errors.notes && <span id="sale-notes-error" className="livestock-field-error" role="alert">{errors.notes.message}</span>}
            </div>
          </div>
        </section>

        <section className="livestock-form-section sales-lines-section">
          <header className="sales-lines-heading">
            <div><h3>Sale lines</h3><p>Choose an eligible source and enter its quantity and whole-unit price.</p></div>
            <button className="button button-secondary sales-add-line" type="button" onClick={() => append(emptyLine())}>
              <Plus size={17} aria-hidden="true" /> Add line
            </button>
          </header>

          <div className="sales-line-list">
            {fields.map((field, index) => {
              const currentLine = watchedLines[index] ?? field
              const sourceOptions = getSaleSourceOptions(options, currentLine.sourceType)
              const currentSource = sourceOptions.find((source) => source.id === currentLine.sourceId)
              const quantityError = errors.lines?.[index]?.quantity
              const sourceError = errors.lines?.[index]?.sourceId
              const priceError = errors.lines?.[index]?.unitPrice
              const total = lineTotal(currentLine)
              const sourceIdField = `sale-line-${index}-source`
              const quantityField = `sale-line-${index}-quantity`
              const priceField = `sale-line-${index}-price`
              return (
                <article className="sales-line" key={field.id}>
                  <div className="sales-line-top">
                    <strong>Line {index + 1}</strong>
                    <button className="sales-remove-line" type="button" aria-label={`Remove sale line ${index + 1}`} disabled={fields.length === 1} onClick={() => remove(index)}>
                      <Trash2 size={16} aria-hidden="true" /><span>Remove</span>
                    </button>
                  </div>
                  <div className="sales-line-fields">
                    <label className="livestock-field">
                      <span>Source type</span>
                      <select
                        id={`sale-line-${index}-type`}
                        {...register(`lines.${index}.sourceType`, {
                          onChange: () => {
                            form.setValue(`lines.${index}.sourceId`, '')
                            clearErrors(`lines.${index}.sourceId`)
                          },
                        })}
                      >
                        {(Object.keys(sourceLabels) as SaleSourceType[]).map((type) => <option key={type} value={type}>{sourceLabels[type]}</option>)}
                      </select>
                    </label>
                    <div className="livestock-field">
                      <label htmlFor={sourceIdField}>Source</label>
                      <select id={sourceIdField} aria-invalid={Boolean(sourceError)} aria-describedby={sourceError ? `${sourceIdField}-error` : `${sourceIdField}-help`} {...register(`lines.${index}.sourceId`)}>
                        <option value="">{sourceOptions.length ? 'Choose a source' : `No eligible ${sourceLabels[currentLine.sourceType].toLocaleLowerCase()}s`}</option>
                        {sourceOptions.map((source) => (
                          <option key={source.id} value={source.id}>
                            {source.label} · {source.available}{source.unit ? ` ${source.unit}` : ' available'}
                          </option>
                        ))}
                      </select>
                      <span id={`${sourceIdField}-help`} className="livestock-field-help">Only active records with available stock or count are shown.</span>
                      {sourceError && <span id={`${sourceIdField}-error`} className="livestock-field-error" role="alert">{sourceError.message}</span>}
                      {currentSource && <span className="sales-source-availability">Available: {currentSource.available}{currentSource.unit ? ` ${currentSource.unit}` : ''}</span>}
                    </div>
                    <div className="livestock-field">
                      <label htmlFor={quantityField}>Quantity</label>
                      <input id={quantityField} type="text" inputMode="decimal" autoComplete="off" aria-invalid={Boolean(quantityError)} aria-describedby={quantityError ? `${quantityField}-error` : undefined} {...register(`lines.${index}.quantity`)} />
                      {quantityError && <span id={`${quantityField}-error`} className="livestock-field-error" role="alert">{quantityError.message}</span>}
                    </div>
                    <div className="livestock-field">
                      <label htmlFor={priceField}>Unit price ({currencyCode})</label>
                      <input id={priceField} type="text" inputMode="numeric" autoComplete="off" aria-invalid={Boolean(priceError)} aria-describedby={priceError ? `${priceField}-error` : 'sale-price-help'} {...register(`lines.${index}.unitPrice`)} />
                      <span id="sale-price-help" className="livestock-field-help">Use whole currency units only; no decimals.</span>
                      {priceError && <span id={`${priceField}-error`} className="livestock-field-error" role="alert">{priceError.message}</span>}
                    </div>
                    <div className="sales-line-total">
                      <span>Line total</span>
                      <strong>{total === null ? '—' : formatSaleMoney(total, currencyCode)}</strong>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>

          {options.products.length === 0 && options.animals.length === 0 && options.batches.length === 0 && (
            <div className="sales-source-note" role="note">
              <CircleAlert size={17} aria-hidden="true" />
              <p>No eligible products, active animals, or poultry batches currently have stock to sell. Add or update records in <Link to={sourceLinks[0]}>Inventory</Link>, <Link to={sourceLinks[1]}>Livestock</Link>, or <Link to={sourceLinks[2]}>Poultry</Link>.</p>
            </div>
          )}

          <div className="sales-estimate">
            <span>Estimated sale total</span>
            <strong>{watchedTotal === null ? '—' : formatSaleMoney(watchedTotal, currencyCode)}</strong>
            <small>Each line is rounded to a whole currency unit before totals are added.</small>
          </div>
        </section>

        <footer className="livestock-form-actions">
          <Link className="button button-secondary" to={pathPrefix}>Cancel</Link>
          <button className="button button-primary" type="submit" disabled={!options.products.length && !options.animals.length && !options.batches.length}>
            Review sale
          </button>
        </footer>
      </form>

      <dialog
        ref={dialogRef}
        className="sales-confirm-dialog inventory-confirm-dialog"
        aria-labelledby="sales-review-title"
        onClose={() => setShowReview(false)}
        onCancel={(event) => {
          if (saving || retrySameRequestOnly) event.preventDefault()
          else setShowReview(false)
        }}
      >
        {reviewInput && (
          <div className="inventory-dialog-content">
            <span className="inventory-dialog-icon"><ShoppingCart size={21} aria-hidden="true" /></span>
            <h3 id="sales-review-title">Review sale</h3>
            <p>Confirm the document details and line amounts before posting this sale.</p>
            <dl className="poultry-confirm-summary">
              <div><dt>Customer</dt><dd>{customerName}</dd></div>
              <div><dt>Sale date</dt><dd>{formatSaleDate(reviewInput.soldOn)}</dd></div>
              {reviewInput.reference && <div><dt>Reference</dt><dd>{reviewInput.reference}</dd></div>}
              <div><dt>Lines</dt><dd>{reviewInput.lines.length}</dd></div>
              <div><dt>Total</dt><dd>{farm ? formatSaleMoney(calculateSaleTotal(reviewInput.lines), farm.currencyCode) : '—'}</dd></div>
            </dl>
            <p className="sales-confirm-note">Posting deducts eligible product stock or animal/bird counts through the atomic sale workflow. Posted sale lines cannot be edited.</p>
            {saveError && <p className="poultry-dialog-error" role="alert">{saveError}</p>}
            <div className="poultry-dialog-actions">
              {!retrySameRequestOnly && <button className="button button-secondary" type="button" disabled={saving} onClick={() => setShowReview(false)}>Edit sale</button>}
              <button className="button button-primary" type="button" data-initial-focus disabled={saving} onClick={confirmSale}>
                {saving ? 'Posting sale…' : retrySameRequestOnly ? 'Retry same sale' : 'Confirm and post'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}
