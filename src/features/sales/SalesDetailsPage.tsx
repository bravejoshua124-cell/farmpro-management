import { useEffect, useState } from 'react'
import { ArrowLeft, CircleAlert, CreditCard, FileText } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import type { SaleDetails, SalePaymentStatus } from './model/salesTypes'
import { useSales } from './SalesProvider'
import { calculateSaleLineTotal, formatSaleDate, formatSaleMoney } from './salesUtils'
import { getSalesErrorMessage } from './data/salesApi'

const paymentStatusLabels: Record<SalePaymentStatus, string> = {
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

export function SalesDetailsPage() {
  const { saleId = '' } = useParams()
  const { getDetails, demoMode, pathPrefix } = useSales()
  const { farm } = useFarm()
  const [sale, setSale] = useState<SaleDetails | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError(null)
    void getDetails(saleId)
      .then((record) => {
        if (!active) return
        setSale(record)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(getSalesErrorMessage(cause))
        setStatus('error')
      })
    return () => {
      active = false
    }
  }, [getDetails, reloadKey, saleId])

  if (status === 'loading') {
    return (
      <div className="sales-page livestock-page">
        <section className="livestock-loading" aria-label="Loading sale details" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
        </section>
      </div>
    )
  }
  if (status === 'error' || !sale) {
    return (
      <div className="sales-page livestock-page">
        <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to sales</Link>
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Sale details are unavailable</h3><p>{error ?? 'This sale could not be found in your farm records.'}</p></div>
          <button className="button button-secondary" type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </section>
      </div>
    )
  }

  const currencyCode = farm?.currencyCode ?? 'UGX'
  return (
    <div className="sales-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> This fictional sale and its payments are local to the browser preview.</p>
        </div>
      )}
      <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to sales</Link>
      <header className="livestock-heading sales-profile-heading">
        <div>
          <h2>{sale.reference || 'Unreferenced sale'}</h2>
          <p>{sale.customerName || 'Walk-in customer'} · Sold {formatSaleDate(sale.soldOn)}</p>
        </div>
        <div className="sales-profile-actions">
          <span className={`sales-status sales-status-${sale.paymentStatus}`}>{paymentStatusLabels[sale.paymentStatus]}</span>
          {BigInt(sale.balanceAmount) > 0n && (
            <Link className="button button-primary" to={`${pathPrefix}/${sale.id}/payments/new`}>
              <CreditCard size={17} aria-hidden="true" /> Record payment
            </Link>
          )}
        </div>
      </header>

      <section className="sales-facts" aria-label="Sale totals">
        <div><span>Sale value</span><strong>{formatSaleMoney(sale.totalAmount, currencyCode)}</strong></div>
        <div><span>Payments received</span><strong>{formatSaleMoney(sale.paidAmount, currencyCode)}</strong></div>
        <div><span>Outstanding balance</span><strong>{formatSaleMoney(sale.balanceAmount, currencyCode)}</strong></div>
      </section>

      <section className="sales-profile-grid">
        <article className="content-card sales-profile-card">
          <header><div><h3>Sale lines</h3><p>{sale.lines.length} {sale.lines.length === 1 ? 'line' : 'lines'} · rounded per line</p></div></header>
          {sale.lines.length ? (
            <ul className="sales-detail-lines">
              {sale.lines.map((line) => (
                <li key={line.id}>
                  <div className="sales-detail-line-source">
                    <Link className="livestock-secondary-link" to={`${demoMode ? '/dashboard-demo' : ''}/${line.sourceType === 'product' ? 'inventory' : line.sourceType === 'animal' ? 'livestock' : 'poultry'}/${line.sourceId}`}>
                      {line.sourceLabel}
                    </Link>
                    <span>{line.sourceType === 'product' ? 'Inventory product' : line.sourceType === 'animal' ? 'Individual animal' : 'Poultry batch'}</span>
                  </div>
                  <div><span>Quantity</span><strong>{line.quantity}{line.unit ? ` ${line.unit}` : ''}</strong></div>
                  <div><span>Unit price</span><strong>{formatSaleMoney(line.unitPrice, currencyCode)}</strong></div>
                  <div><span>Line total</span><strong>{formatSaleMoney(calculateSaleLineTotal(line.quantity, line.unitPrice), currencyCode)}</strong></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sales-empty-copy">This sale has no readable line items.</p>
          )}
        </article>

        <article className="content-card sales-profile-card">
          <header><div><h3>Document</h3><p>Posted sale records are read-only.</p></div><FileText size={19} aria-hidden="true" /></header>
          <dl className="sales-document-facts">
            <div><dt>Customer</dt><dd>{sale.customerId ? <Link className="livestock-secondary-link" to={`${pathPrefix}/customers/${sale.customerId}/edit`}>{sale.customerName || 'Customer'}</Link> : 'Walk-in'}</dd></div>
            <div><dt>Sale date</dt><dd>{formatSaleDate(sale.soldOn)}</dd></div>
            <div><dt>Reference</dt><dd>{sale.reference || 'Not provided'}</dd></div>
            <div><dt>Document ID</dt><dd>{sale.id}</dd></div>
          </dl>
          {sale.notes && <div className="sales-notes"><span>Notes</span><p>{sale.notes}</p></div>}
          <p className="sales-immutable-note">Sale lines are immutable after posting. Payments are recorded separately and do not rewrite the sale document.</p>
        </article>

        <article className="content-card sales-profile-card sales-payment-history">
          <header><div><h3>Payment history</h3><p>{sale.payments.length} recorded {sale.payments.length === 1 ? 'payment' : 'payments'}</p></div></header>
          {sale.payments.length ? (
            <ul className="sales-payment-list">
              {sale.payments.map((payment) => (
                <li key={payment.id}>
                  <div><strong>{formatSaleMoney(payment.amount, currencyCode)}</strong><span>{formatSaleDate(payment.paidOn)}</span></div>
                  <div><span>{payment.method ? paymentMethodLabels[payment.method] ?? payment.method : 'Method not specified'}</span><span>{payment.reference || 'No payment reference'}</span></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sales-empty-copy">No payments have been recorded for this sale.</p>
          )}
        </article>
      </section>
    </div>
  )
}
