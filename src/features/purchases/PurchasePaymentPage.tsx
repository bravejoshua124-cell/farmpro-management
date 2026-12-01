import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, CircleAlert, CreditCard } from 'lucide-react'
import { useForm, type SubmitHandler } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { PurchasesOperationOutcomeError, getPurchasesErrorMessage } from './data/purchasesApi'
import { usePurchases } from './PurchasesProvider'
import {
  getPurchasePaymentInput,
  purchasePaymentFormSchema,
  type PurchasePaymentFormData,
  type PurchasePaymentFormValues,
} from './model/purchaseFormSchema'
import { paymentMethods, type PaymentMethod } from '../../shared/paymentMethods'
import type { PurchaseDetails } from './model/purchaseTypes'
import { formatPurchaseDate, formatPurchaseMoney, toWholePurchaseAmount } from './purchaseUtils'

const methodLabels: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  mobile_money: 'Mobile money',
  card: 'Card',
  other: 'Other',
}

function localDateToday() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function PurchasePaymentPage() {
  const { purchaseId = '' } = useParams()
  const { getDetails, recordPayment, demoMode, pathPrefix } = usePurchases()
  const { farm } = useFarm()
  const navigate = useNavigate()
  const [purchase, setPurchase] = useState<PurchaseDetails | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [reviewInput, setReviewInput] = useState<ReturnType<typeof getPurchasePaymentInput> | null>(null)
  const [showReview, setShowReview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [retrySameRequestOnly, setRetrySameRequestOnly] = useState(false)
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const requestId = useRef('')
  const requestSignature = useRef('')
  const form = useForm<PurchasePaymentFormValues, undefined, PurchasePaymentFormData>({
    resolver: zodResolver(purchasePaymentFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { amount: '', paidOn: localDateToday(), method: '', reference: '' },
  })
  const { register, handleSubmit, setError, setFocus, formState: { errors } } = form

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    void getDetails(purchaseId)
      .then((record) => {
        if (!active) return
        setPurchase(record)
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setLoadError(getPurchasesErrorMessage(cause))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [getDetails, purchaseId])

  useEffect(() => setFocus('amount'), [setFocus])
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

  const openReview: SubmitHandler<PurchasePaymentFormData> = (values) => {
    if (!purchase) return
    const amount = toWholePurchaseAmount(values.amount)
    if (amount <= 0n || amount > toWholePurchaseAmount(purchase.balanceAmount)) {
      setError('amount', {
        type: 'validate',
        message: 'Enter a positive amount no greater than the current outstanding balance.',
      })
      setShowErrorSummary(true)
      return
    }
    setSaveError(null)
    setRetrySameRequestOnly(false)
    setShowErrorSummary(false)
    setReviewInput(getPurchasePaymentInput(values))
    setShowReview(true)
  }

  const confirmPayment = async () => {
    if (!purchase || !reviewInput || saving) return
    const signature = JSON.stringify({ purchaseId, ...reviewInput })
    if (requestSignature.current !== signature) {
      requestSignature.current = signature
      requestId.current = window.crypto.randomUUID()
    }
    setSaving(true)
    setSaveError(null)
    try {
      await recordPayment(purchase.id, reviewInput, requestId.current)
      navigate(`${pathPrefix}/${purchase.id}`, { replace: true })
    } catch (cause) {
      setSaveError(getPurchasesErrorMessage(cause))
      setRetrySameRequestOnly(cause instanceof PurchasesOperationOutcomeError && cause.retrySameRequestOnly)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="sales-page purchases-page livestock-page"><section className="livestock-loading" aria-label="Loading purchase" aria-live="polite"><span className="livestock-skeleton livestock-skeleton-wide" /><span className="livestock-skeleton" /></section></div>
  }
  if (loadError || !purchase) {
    return (
      <div className="sales-page purchases-page livestock-page">
        <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to purchases</Link>
        <section className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><h3>Payment cannot be recorded</h3><p>{loadError ?? 'This purchase could not be found.'}</p></div></section>
      </div>
    )
  }

  const currencyCode = farm?.currencyCode ?? 'UGX'
  const invalidFields = [
    errors.amount ? ['payment-amount', 'Amount', errors.amount.message] : null,
    errors.paidOn ? ['payment-date', 'Payment date', errors.paidOn.message] : null,
    errors.method ? ['payment-method', 'Payment method', errors.method.message] : null,
    errors.reference ? ['payment-reference', 'Reference', errors.reference.message] : null,
  ].filter((field): field is [string, string, string] => Boolean(field))

  return (
    <div className="sales-page purchases-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> Payment changes stay in this local browser preview.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={`${pathPrefix}/${purchase.id}`}><ArrowLeft size={17} aria-hidden="true" /> Back to purchase</Link>
      <header className="livestock-heading livestock-form-heading">
        <div>
          <h2>Record supplier payment</h2>
          <p>{purchase.reference || 'Unreferenced purchase'} · {purchase.supplierName || 'Walk-in supplier'}</p>
        </div>
      </header>
      <section className="sales-payment-balance" aria-label="Current purchase balance">
        <div><span>Purchase total</span><strong>{formatPurchaseMoney(purchase.totalAmount, currencyCode)}</strong></div>
        <div><span>Paid so far</span><strong>{formatPurchaseMoney(purchase.paidAmount, currencyCode)}</strong></div>
        <div><span>Outstanding</span><strong>{formatPurchaseMoney(purchase.balanceAmount, currencyCode)}</strong></div>
      </section>

      {toWholePurchaseAmount(purchase.balanceAmount) <= 0n ? (
        <section className="livestock-empty">
          <span className="livestock-empty-icon" aria-hidden="true"><CreditCard size={24} /></span>
          <h3>This purchase is settled</h3>
          <p>No further payment can be recorded against its current balance.</p>
          <Link className="button button-secondary" to={`${pathPrefix}/${purchase.id}`}>Return to purchase</Link>
        </section>
      ) : (
        <>
          {showErrorSummary && invalidFields.length > 0 && (
            <div className="poultry-error-summary sales-error-summary" role="alert" tabIndex={-1} ref={errorSummaryRef}>
              <strong>Review this payment before continuing:</strong>
              <ul>{invalidFields.map(([id, label, message]) => <li key={id}><a href={`#${id}`}>{label}: {message}</a></li>)}</ul>
            </div>
          )}
          <form className="livestock-form sales-payment-form" noValidate onSubmit={handleSubmit(openReview, () => setShowErrorSummary(true))}>
            <section className="livestock-form-section">
              <header><h3>Payment details</h3><p>Payments are recorded separately and cannot exceed the current balance.</p></header>
              <div className="livestock-form-grid sales-detail-grid">
                <div className="livestock-field">
                  <label htmlFor="payment-amount">Amount ({currencyCode})</label>
                  <input id="payment-amount" type="text" inputMode="numeric" autoComplete="off" aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? 'payment-amount-error' : 'payment-amount-help'} {...register('amount')} />
                  <span id="payment-amount-help" className="livestock-field-help">Whole currency units only; maximum {formatPurchaseMoney(purchase.balanceAmount, currencyCode)}.</span>
                  {errors.amount && <span id="payment-amount-error" className="livestock-field-error" role="alert">{errors.amount.message}</span>}
                </div>
                <label className="livestock-field" htmlFor="payment-date">
                  <span>Payment date</span>
                  <input id="payment-date" type="date" aria-invalid={Boolean(errors.paidOn)} aria-describedby={errors.paidOn ? 'payment-date-error' : undefined} {...register('paidOn')} />
                  {errors.paidOn && <span id="payment-date-error" className="livestock-field-error" role="alert">{errors.paidOn.message}</span>}
                </label>
                <label className="livestock-field" htmlFor="payment-method">
                  <span>Method <span className="sales-optional">(optional)</span></span>
                  <select id="payment-method" aria-invalid={Boolean(errors.method)} aria-describedby={errors.method ? 'payment-method-error' : undefined} {...register('method')}>
                    <option value="">Not specified</option>
                    {paymentMethods.map((method) => <option value={method} key={method}>{methodLabels[method]}</option>)}
                  </select>
                  {errors.method && <span id="payment-method-error" className="livestock-field-error" role="alert">{errors.method.message}</span>}
                </label>
                <div className="livestock-field">
                  <label htmlFor="payment-reference">Payment reference <span className="sales-optional">(optional)</span></label>
                  <input id="payment-reference" type="text" autoComplete="off" aria-invalid={Boolean(errors.reference)} aria-describedby={errors.reference ? 'payment-reference-error' : undefined} {...register('reference')} />
                  {errors.reference && <span id="payment-reference-error" className="livestock-field-error" role="alert">{errors.reference.message}</span>}
                </div>
              </div>
            </section>
            <footer className="livestock-form-actions">
              <Link className="button button-secondary" to={`${pathPrefix}/${purchase.id}`}>Cancel</Link>
              <button className="button button-primary" type="submit">Review payment</button>
            </footer>
          </form>
        </>
      )}

      <dialog
        ref={dialogRef}
        className="sales-confirm-dialog inventory-confirm-dialog"
        aria-labelledby="payment-review-title"
        onClose={() => setShowReview(false)}
        onCancel={(event) => {
          if (saving || retrySameRequestOnly) event.preventDefault()
          else setShowReview(false)
        }}
      >
        {reviewInput && (
          <div className="inventory-dialog-content">
            <span className="inventory-dialog-icon"><CreditCard size={21} aria-hidden="true" /></span>
            <h3 id="payment-review-title">Review payment</h3>
            <p>Confirm this payment against the current purchase balance.</p>
            <dl className="poultry-confirm-summary">
              <div><dt>Purchase</dt><dd>{purchase.reference || 'Unreferenced purchase'}</dd></div>
              <div><dt>Amount</dt><dd>{formatPurchaseMoney(reviewInput.amount, currencyCode)}</dd></div>
              <div><dt>Payment date</dt><dd>{formatPurchaseDate(reviewInput.paidOn)}</dd></div>
              <div><dt>Method</dt><dd>{reviewInput.method ? methodLabels[reviewInput.method] : 'Not specified'}</dd></div>
            </dl>
            {saveError && <p className="poultry-dialog-error" role="alert">{saveError}</p>}
            <div className="poultry-dialog-actions">
              {!retrySameRequestOnly && <button className="button button-secondary" type="button" disabled={saving} onClick={() => setShowReview(false)}>Edit payment</button>}
              <button className="button button-primary" type="button" data-initial-focus disabled={saving} onClick={confirmPayment}>
                {saving ? 'Recording payment…' : retrySameRequestOnly ? 'Retry same payment' : 'Confirm payment'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}
