import { useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, CircleAlert, Plus, Search, ShoppingCart, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useFarm } from '../../app/providers/FarmProvider'
import { useSales } from './SalesProvider'
import { formatSaleDate, formatSaleMoney, filterSales, sortSales, summarizeSales } from './salesUtils'
import type { SalePaymentStatus, SaleSort } from './model/salesTypes'

const pageSize = 20
const statusLabels: Record<SalePaymentStatus, string> = {
  unpaid: 'Unpaid',
  partial: 'Part paid',
  settled: 'Settled',
}

export function SalesListPage() {
  const { sales, status, error, refresh, demoMode, pathPrefix } = useSales()
  const { farm } = useFarm()
  const [search, setSearch] = useState('')
  const [paymentStatus, setPaymentStatus] = useState<SalePaymentStatus | ''>('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortBy, setSortBy] = useState<SaleSort>('recent')
  const [currentPage, setCurrentPage] = useState(1)

  const visibleSales = useMemo(() => sortSales(filterSales(sales, {
    search,
    status: paymentStatus,
    dateFrom,
    dateTo,
  }), sortBy), [dateFrom, dateTo, paymentStatus, sales, search, sortBy])
  const summary = useMemo(() => summarizeSales(visibleSales), [visibleSales])

  useEffect(() => setCurrentPage(1), [dateFrom, dateTo, paymentStatus, search, sortBy])

  const pageCount = Math.max(1, Math.ceil(visibleSales.length / pageSize))
  const page = Math.min(currentPage, pageCount)
  const pageSales = visibleSales.slice((page - 1) * pageSize, page * pageSize)
  const firstItem = visibleSales.length ? (page - 1) * pageSize + 1 : 0
  const lastItem = Math.min(page * pageSize, visibleSales.length)

  const clearFilters = () => {
    setSearch('')
    setPaymentStatus('')
    setDateFrom('')
    setDateTo('')
    setSortBy('recent')
  }

  return (
    <div className="sales-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional sales and payments stay in this browser preview and are never sent to Supabase.</p>
        </div>
      )}

      <header className="livestock-heading sales-heading">
        <div>
          <h2>Sales</h2>
          <p>Record sales, follow payments, and keep stock deductions in the same transaction.</p>
        </div>
        <div className="sales-heading-actions">
          <Link className="button button-secondary" to={`${pathPrefix}/customers`}>Manage customers</Link>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={18} aria-hidden="true" /> Record sale
          </Link>
        </div>
      </header>

      {status === 'ready' && (
        <section className="sales-summary" aria-label="Current sales view summary" aria-live="polite">
          <p><strong>{summary.saleCount}</strong><span>Sales in view</span></p>
          <p><strong>{farm ? formatSaleMoney(summary.totalAmount, farm.currencyCode) : '—'}</strong><span>Sale value</span></p>
          <p><strong>{farm ? formatSaleMoney(summary.paidAmount, farm.currencyCode) : '—'}</strong><span>Payments received</span></p>
          <p><strong>{farm ? formatSaleMoney(summary.balanceAmount, farm.currencyCode) : '—'}</strong><span>Open receivables</span></p>
        </section>
      )}

      {status === 'loading' ? (
        <section className="livestock-loading" aria-label="Loading sales" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
        </section>
      ) : status === 'error' ? (
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Sales could not be loaded</h3><p>{error}</p></div>
          <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
        </section>
      ) : sales.length === 0 ? (
        <section className="livestock-empty">
          <span className="livestock-empty-icon" aria-hidden="true"><ShoppingCart size={25} /></span>
          <h3>No sales recorded yet</h3>
          <p>Record a sale to bring its lines, stock or livestock deductions, and customer payments together.</p>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={17} aria-hidden="true" /> Record your first sale
          </Link>
        </section>
      ) : (
        <section className="livestock-records sales-records" aria-labelledby="sales-records-heading">
          <div className="livestock-records-heading">
            <div>
              <h3 id="sales-records-heading">Sales register</h3>
              <p>{visibleSales.length} of {sales.length} sales · totals follow the current view</p>
            </div>
            <ArrowDownUp size={18} aria-hidden="true" />
          </div>

          <div className="livestock-filters sales-filters" aria-label="Search and filter sales">
            <label className="livestock-search">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">Search sales</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search reference, customer, or sale ID"
              />
            </label>
            <label>
              <span className="sr-only">Filter by payment status</span>
              <select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value as SalePaymentStatus | '')}>
                <option value="">All payment statuses</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Part paid</option>
                <option value="settled">Settled</option>
              </select>
            </label>
            <label className="sales-date-filter">
              <span>From</span>
              <input aria-label="Sales from date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            </label>
            <label className="sales-date-filter">
              <span>To</span>
              <input aria-label="Sales to date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
            </label>
            <label className="livestock-sort">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="sr-only">Sort sales</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SaleSort)}>
                <option value="recent">Newest date</option>
                <option value="oldest">Oldest date</option>
                <option value="total-high">Highest value</option>
                <option value="total-low">Lowest value</option>
                <option value="customer">Customer A–Z</option>
              </select>
            </label>
          </div>

          {visibleSales.length === 0 ? (
            <div className="livestock-no-results" role="status">
              <h4>No sales match those filters</h4>
              <p>Adjust the search, payment status, or document date range.</p>
              <button className="text-link" type="button" onClick={clearFilters}>Clear filters</button>
            </div>
          ) : (
            <>
              <div className="sales-table-wrap livestock-table-wrap">
                <table className="sales-table livestock-table">
                  <caption className="sr-only">Sales documents and their calculated payment balances</caption>
                  <thead>
                    <tr>
                      <th scope="col">Reference</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Sale date</th>
                      <th scope="col">Lines</th>
                      <th scope="col">Total</th>
                      <th scope="col">Paid</th>
                      <th scope="col">Balance</th>
                      <th scope="col">Payment status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageSales.map((sale) => (
                      <tr key={sale.id}>
                        <td>
                          <Link className="sales-record-link" to={`${pathPrefix}/${sale.id}`}>
                            <strong>{sale.reference || 'Unreferenced sale'}</strong>
                            <span>{sale.id}</span>
                          </Link>
                        </td>
                        <td>{sale.customerName || 'Walk-in'}</td>
                        <td>{formatSaleDate(sale.soldOn)}</td>
                        <td>{sale.lineCount}</td>
                        <td className="sales-amount">{farm ? formatSaleMoney(sale.totalAmount, farm.currencyCode) : '—'}</td>
                        <td className="sales-amount">{farm ? formatSaleMoney(sale.paidAmount, farm.currencyCode) : '—'}</td>
                        <td className="sales-amount">{farm ? formatSaleMoney(sale.balanceAmount, farm.currencyCode) : '—'}</td>
                        <td><span className={`sales-status sales-status-${sale.paymentStatus}`}>{statusLabels[sale.paymentStatus]}</span></td>
                        <td><Link className="livestock-secondary-link" to={`${pathPrefix}/${sale.id}`}>View</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="sales-mobile-list" aria-label="Sales">
                {pageSales.map((sale) => (
                  <li key={sale.id}>
                    <Link to={`${pathPrefix}/${sale.id}`} className="sales-mobile-record">
                      <span className="sales-mobile-title">
                        <strong>{sale.reference || 'Unreferenced sale'}</strong>
                        <span className={`sales-status sales-status-${sale.paymentStatus}`}>{statusLabels[sale.paymentStatus]}</span>
                      </span>
                      <span>{sale.customerName || 'Walk-in'} · {formatSaleDate(sale.soldOn)}</span>
                      <span>{sale.lineCount} {sale.lineCount === 1 ? 'line' : 'lines'}</span>
                      <span className="sales-mobile-amount">
                        <strong>{farm ? formatSaleMoney(sale.totalAmount, farm.currencyCode) : '—'}</strong>
                        <span>{farm ? `${formatSaleMoney(sale.balanceAmount, farm.currencyCode)} outstanding` : 'Balance unavailable'}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              {pageCount > 1 && (
                <nav className="livestock-pagination" aria-label="Sales pages">
                  <span>Showing {firstItem}–{lastItem} of {visibleSales.length}</span>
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
