import { useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, Building2, CircleAlert, PackagePlus, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { usePurchases } from './PurchasesProvider'
import { formatPurchaseDate, formatPurchaseMoney, filterPurchases, sortPurchases, summarizePurchases } from './purchaseUtils'
import type { PurchasePaymentStatus, PurchaseSort } from './model/purchaseTypes'

const pageSize = 20
const statusLabels: Record<PurchasePaymentStatus, string> = {
  unpaid: 'Unpaid',
  partial: 'Part paid',
  settled: 'Settled',
}

export function PurchasesListPage() {
  const { purchases, options, status, error, refresh, demoMode, pathPrefix } = usePurchases()
  const { farm } = useFarm()
  const [search, setSearch] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [paymentStatus, setPaymentStatus] = useState<PurchasePaymentStatus | ''>('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortBy, setSortBy] = useState<PurchaseSort>('recent')
  const [currentPage, setCurrentPage] = useState(1)

  const visiblePurchases = useMemo(() => sortPurchases(filterPurchases(purchases, {
    search,
    supplierId,
    status: paymentStatus,
    dateFrom,
    dateTo,
  }), sortBy), [dateFrom, dateTo, paymentStatus, purchases, search, sortBy, supplierId])
  const summary = useMemo(() => summarizePurchases(visiblePurchases), [visiblePurchases])

  useEffect(() => setCurrentPage(1), [dateFrom, dateTo, paymentStatus, search, sortBy, supplierId])

  const pageCount = Math.max(1, Math.ceil(visiblePurchases.length / pageSize))
  const page = Math.min(currentPage, pageCount)
  const pagePurchases = visiblePurchases.slice((page - 1) * pageSize, page * pageSize)
  const firstItem = visiblePurchases.length ? (page - 1) * pageSize + 1 : 0
  const lastItem = Math.min(page * pageSize, visiblePurchases.length)
  const currencyCode = farm?.currencyCode ?? 'UGX'

  const clearFilters = () => {
    setSearch('')
    setSupplierId('')
    setPaymentStatus('')
    setDateFrom('')
    setDateTo('')
    setSortBy('recent')
  }

  return (
    <div className="sales-page purchases-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional purchases and supplier payments stay in this browser preview and are never sent to Supabase.</p>
        </div>
      )}

      <header className="livestock-heading sales-heading">
        <div>
          <h2>Purchases</h2>
          <p>Record inventory receipts, review supplier balances, and keep each posted document read-only.</p>
        </div>
        <div className="sales-profile-actions">
          <Link className="button button-secondary" to={`${pathPrefix}/suppliers`}>
            <Building2 size={17} aria-hidden="true" /> Suppliers
          </Link>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={18} aria-hidden="true" /> Record purchase
          </Link>
        </div>
      </header>

      {status === 'ready' && (
        <section className="sales-summary" aria-label="Current purchases view summary" aria-live="polite">
          <p><strong>{summary.purchaseCount}</strong><span>Purchases in view</span></p>
          <p><strong>{formatPurchaseMoney(summary.totalAmount, currencyCode)}</strong><span>Purchase value</span></p>
          <p><strong>{formatPurchaseMoney(summary.paidAmount, currencyCode)}</strong><span>Supplier payments</span></p>
          <p><strong>{formatPurchaseMoney(summary.balanceAmount, currencyCode)}</strong><span>Outstanding payables</span></p>
        </section>
      )}

      {status === 'loading' ? (
        <section className="livestock-loading" aria-label="Loading purchases" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
        </section>
      ) : status === 'error' ? (
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Purchases could not be loaded</h3><p>{error}</p></div>
          <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
        </section>
      ) : purchases.length === 0 ? (
        <section className="livestock-empty">
          <span className="livestock-empty-icon" aria-hidden="true"><PackagePlus size={25} /></span>
          <h3>No purchases recorded yet</h3>
          <p>Record an inventory receipt to update stock and keep the supplier payment balance together.</p>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={17} aria-hidden="true" /> Record your first purchase
          </Link>
        </section>
      ) : (
        <section className="livestock-records sales-records" aria-labelledby="purchases-records-heading">
          <div className="livestock-records-heading">
            <div>
              <h3 id="purchases-records-heading">Purchase register</h3>
              <p>{visiblePurchases.length} of {purchases.length} purchases · totals follow the current view</p>
            </div>
            <ArrowDownUp size={18} aria-hidden="true" />
          </div>

          <div className="livestock-filters sales-filters purchases-filters" aria-label="Search and filter purchases">
            <label className="livestock-search">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">Search purchases</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search reference, supplier, or purchase ID"
              />
            </label>
            <label>
              <span className="sr-only">Filter by supplier</span>
              <select aria-label="Filter by supplier" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
                <option value="">All suppliers</option>
                <option value="walk-in">Walk-in</option>
                {options.suppliers.map((supplier) => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by payment status</span>
              <select aria-label="Filter by payment status" value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value as PurchasePaymentStatus | '')}>
                <option value="">All payment statuses</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Part paid</option>
                <option value="settled">Settled</option>
              </select>
            </label>
            <label className="sales-date-filter">
              <span>From</span>
              <input aria-label="Purchases from date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            </label>
            <label className="sales-date-filter">
              <span>To</span>
              <input aria-label="Purchases to date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
            </label>
            <label className="livestock-sort">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="sr-only">Sort purchases</span>
              <select aria-label="Sort purchases" value={sortBy} onChange={(event) => setSortBy(event.target.value as PurchaseSort)}>
                <option value="recent">Newest date</option>
                <option value="oldest">Oldest date</option>
                <option value="total-high">Highest value</option>
                <option value="total-low">Lowest value</option>
                <option value="supplier">Supplier A–Z</option>
              </select>
            </label>
          </div>

          {visiblePurchases.length === 0 ? (
            <div className="livestock-no-results" role="status">
              <h4>No purchases match those filters</h4>
              <p>Adjust the search, supplier, payment status, or document date range.</p>
              <button className="text-link" type="button" onClick={clearFilters}>Clear filters</button>
            </div>
          ) : (
            <>
              <div className="sales-table-wrap livestock-table-wrap">
                <table className="sales-table livestock-table">
                  <caption className="sr-only">Purchases and their calculated payment balances</caption>
                  <thead>
                    <tr>
                      <th scope="col">Reference</th>
                      <th scope="col">Supplier</th>
                      <th scope="col">Purchase date</th>
                      <th scope="col">Lines</th>
                      <th scope="col">Total</th>
                      <th scope="col">Paid</th>
                      <th scope="col">Balance</th>
                      <th scope="col">Payment status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagePurchases.map((purchase) => (
                      <tr key={purchase.id}>
                        <td>
                          <Link className="sales-record-link" to={`${pathPrefix}/${purchase.id}`}>
                            <strong>{purchase.reference || 'Unreferenced purchase'}</strong>
                            <span>{purchase.id}</span>
                          </Link>
                        </td>
                        <td>{purchase.supplierName || 'Walk-in'}</td>
                        <td>{formatPurchaseDate(purchase.purchasedOn)}</td>
                        <td>{purchase.lineCount}</td>
                        <td className="sales-amount">{formatPurchaseMoney(purchase.totalAmount, currencyCode)}</td>
                        <td className="sales-amount">{formatPurchaseMoney(purchase.paidAmount, currencyCode)}</td>
                        <td className="sales-amount">{formatPurchaseMoney(purchase.balanceAmount, currencyCode)}</td>
                        <td><span className={`sales-status sales-status-${purchase.paymentStatus}`}>{statusLabels[purchase.paymentStatus]}</span></td>
                        <td><Link className="livestock-secondary-link" to={`${pathPrefix}/${purchase.id}`}>View</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="sales-mobile-list" aria-label="Purchases">
                {pagePurchases.map((purchase) => (
                  <li key={purchase.id}>
                    <Link to={`${pathPrefix}/${purchase.id}`} className="sales-mobile-record">
                      <span className="sales-mobile-title">
                        <strong>{purchase.reference || 'Unreferenced purchase'}</strong>
                        <span className={`sales-status sales-status-${purchase.paymentStatus}`}>{statusLabels[purchase.paymentStatus]}</span>
                      </span>
                      <span>{purchase.supplierName || 'Walk-in'} · {formatPurchaseDate(purchase.purchasedOn)}</span>
                      <span>{purchase.lineCount} {purchase.lineCount === 1 ? 'line' : 'lines'}</span>
                      <span className="sales-mobile-amount">
                        <strong>{formatPurchaseMoney(purchase.totalAmount, currencyCode)}</strong>
                        <span>{formatPurchaseMoney(purchase.balanceAmount, currencyCode)} outstanding</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              {pageCount > 1 && (
                <nav className="livestock-pagination" aria-label="Purchase pages">
                  <span>Showing {firstItem}–{lastItem} of {visiblePurchases.length}</span>
                  <div>
                    <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setCurrentPage(page - 1)}>Previous</button>
                    <span>Page {page} of {pageCount}</span>
                    <button className="button button-secondary" type="button" disabled={page >= pageCount} onClick={() => setCurrentPage(page + 1)}>Next</button>
                  </div>
                </nav>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
