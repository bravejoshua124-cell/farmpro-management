import { useEffect, useState } from 'react'
import { ArrowLeft, CircleAlert, CreditCard, FileText } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { getPurchasesErrorMessage } from './data/purchasesApi'
import type { PurchaseDetails, PurchasePaymentStatus } from './model/purchaseTypes'
import { usePurchases } from './PurchasesProvider'
import { formatPurchaseDate, formatPurchaseMoney, formatPurchaseQuantity } from './purchaseUtils'

const statusLabels: Record<PurchasePaymentStatus, string> = {
  unpaid: 'Unpaid',
  partial: 'Part paid',
  settled: 'Settled',
}

const paymentMethodLabels: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  mobile_money: 'Mobile money',
  card: 'Card',
  other: 'Other',
}

export function PurchaseDetailsPage() {
  const { purchaseId = '' } = useParams()
  const { getDetails, demoMode, pathPrefix } = usePurchases()
  const { farm } = useFarm()
  const [purchase, setPurchase] = useState<PurchaseDetails | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError(null)
    void getDetails(purchaseId)
      .then((record) => {
        if (!active) return
        setPurchase(record)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(getPurchasesErrorMessage(cause))
        setStatus('error')
      })
    return () => {
      active = false
    }
  }, [getDetails, purchaseId, reloadKey])

  if (status === 'loading') {
    return (
      <div className="sales-page purchases-page livestock-page">
        <section className="livestock-loading" aria-label="Loading purchase details" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
        </section>
      </div>
    )
  }
  if (status === 'error' || !purchase) {
    return (
      <div className="sales-page purchases-page livestock-page">
        <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to purchases</Link>
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Purchase details are unavailable</h3><p>{error ?? 'This purchase could not be found in your farm records.'}</p></div>
          <button className="button button-secondary" type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </section>
      </div>
    )
  }

  const currencyCode = farm?.currencyCode ?? 'UGX'
  return (
    <div className="sales-page purchases-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> This fictional purchase and its payments are local to the browser preview.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to purchases</Link>
      <header className="livestock-heading sales-profile-heading">
        <div>
          <h2>{purchase.reference || 'Unreferenced purchase'}</h2>
          <p>{purchase.supplierName || 'Walk-in supplier'} · Purchased {formatPurchaseDate(purchase.purchasedOn)}</p>
        </div>
        <div className="sales-profile-actions">
          <span className={`sales-status sales-status-${purchase.paymentStatus}`}>{statusLabels[purchase.paymentStatus]}</span>
          {BigInt(purchase.balanceAmount) > 0n && (
            <Link className="button button-primary" to={`${pathPrefix}/${purchase.id}/payments/new`}>
              <CreditCard size={17} aria-hidden="true" /> Record payment
            </Link>
          )}
        </div>
      </header>

      <section className="sales-facts" aria-label="Purchase totals">
        <div><span>Purchase value</span><strong>{formatPurchaseMoney(purchase.totalAmount, currencyCode)}</strong></div>
        <div><span>Payments made</span><strong>{formatPurchaseMoney(purchase.paidAmount, currencyCode)}</strong></div>
        <div><span>Outstanding balance</span><strong>{formatPurchaseMoney(purchase.balanceAmount, currencyCode)}</strong></div>
      </section>

      <section className="sales-profile-grid">
        <article className="content-card sales-profile-card">
          <header><div><h3>Inventory lines</h3><p>{purchase.lines.length} recorded {purchase.lines.length === 1 ? 'line item' : 'line items'}</p></div></header>
          {purchase.lines.length ? (
            <ul className="sales-detail-lines purchases-detail-lines">
              {purchase.lines.map((line) => (
                <li key={line.id}>
                  <div className="sales-detail-line-source">
                    <Link className="livestock-secondary-link" to={`${demoMode ? '/dashboard-demo' : ''}/inventory/${line.itemId}`}>
                      {line.itemName}
                    </Link>
                    <span>Inventory item</span>
                  </div>
                  <div><span>Quantity received</span><strong>{formatPurchaseQuantity(line.quantity)} {line.unit}</strong></div>
                  <div><span>Unit cost</span><strong>{formatPurchaseMoney(line.unitCost, currencyCode)}</strong></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sales-empty-copy">This purchase has no readable line items.</p>
          )}
        </article>

        <article className="content-card sales-profile-card">
          <header><div><h3>Document</h3><p>Posted purchase records are read-only.</p></div><FileText size={19} aria-hidden="true" /></header>
          <dl className="sales-document-facts">
            <div><dt>Supplier</dt><dd>{purchase.supplierId ? <Link className="livestock-secondary-link" to={`${pathPrefix}/suppliers/${purchase.supplierId}/edit`}>{purchase.supplierName || 'Supplier'}</Link> : 'Walk-in / unregistered'}</dd></div>
            <div><dt>Purchase date</dt><dd>{formatPurchaseDate(purchase.purchasedOn)}</dd></div>
            <div><dt>Reference</dt><dd>{purchase.reference || 'Not provided'}</dd></div>
            <div><dt>Document ID</dt><dd>{purchase.id}</dd></div>
          </dl>
          {purchase.notes && <div className="sales-notes"><span>Notes</span><p>{purchase.notes}</p></div>}
          <p className="sales-immutable-note">Purchase lines are immutable after posting. Supplier payments are recorded separately and do not rewrite the receipt.</p>
        </article>

        <article className="content-card sales-profile-card sales-payment-history">
          <header><div><h3>Supplier payment history</h3><p>{purchase.payments.length} recorded {purchase.payments.length === 1 ? 'payment' : 'payments'}</p></div></header>
          {purchase.payments.length ? (
            <ul className="sales-payment-list">
              {purchase.payments.map((payment) => (
                <li key={payment.id}>
                  <div><strong>{formatPurchaseMoney(payment.amount, currencyCode)}</strong><span>{formatPurchaseDate(payment.paidOn)}</span></div>
                  <div><span>{payment.method ? paymentMethodLabels[payment.method] ?? payment.method : 'Method not specified'}</span><span>{payment.reference || 'No payment reference'}</span></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sales-empty-copy">No supplier payments have been recorded for this purchase.</p>
          )}
        </article>
      </section>
    </div>
  )
}
