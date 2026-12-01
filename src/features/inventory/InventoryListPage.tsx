import { useEffect, useMemo, useState } from 'react'
import { Boxes, CircleAlert, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useInventory } from './InventoryProvider'
import { inventoryCategories } from './model/inventoryTypes'
import {
  formatInventoryQuantity,
  inventoryCategoryLabels,
  inventoryStockLabels,
  sortInventoryItems,
} from './inventoryUtils'
import type { InventorySort, InventoryStockStatus } from './model/inventoryTypes'

const pageSize = 20
const stockFilters: { value: '' | InventoryStockStatus; label: string }[] = [
  { value: '', label: 'All stock statuses' },
  { value: 'in-stock', label: 'In stock' },
  { value: 'low', label: 'Low stock' },
  { value: 'out', label: 'Out of stock' },
  { value: 'retired', label: 'Retired' },
]

export function InventoryListPage() {
  const { items, status, error, refresh, demoMode, pathPrefix } = useInventory()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [stockStatus, setStockStatus] = useState<'' | InventoryStockStatus>('')
  const [sortBy, setSortBy] = useState<InventorySort>('name')
  const [currentPage, setCurrentPage] = useState(1)

  const activeItems = items.filter((item) => item.isActive)
  const lowStockCount = activeItems.filter((item) => item.stockStatus === 'low').length
  const zeroBalanceCount = activeItems.filter((item) => item.quantityOnHand === 0).length
  const retiredCount = items.length - activeItems.length

  const visibleItems = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return sortInventoryItems(items.filter((item) => {
      const matchesText = !term || [
        item.name,
        inventoryCategoryLabels[item.category],
        item.unit,
      ].some((value) => value.toLocaleLowerCase().includes(term))
      return matchesText
        && (!category || item.category === category)
        && (!stockStatus || item.stockStatus === stockStatus)
    }), sortBy)
  }, [category, items, search, sortBy, stockStatus])

  useEffect(() => setCurrentPage(1), [category, search, sortBy, stockStatus])

  const pageCount = Math.max(1, Math.ceil(visibleItems.length / pageSize))
  const page = Math.min(currentPage, pageCount)
  const pageItems = visibleItems.slice((page - 1) * pageSize, page * pageSize)
  const firstItem = visibleItems.length ? (page - 1) * pageSize + 1 : 0
  const lastItem = Math.min(page * pageSize, visibleItems.length)

  const clearFilters = () => {
    setSearch('')
    setCategory('')
    setStockStatus('')
    setSortBy('name')
  }

  return (
    <div className="inventory-page livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional items stay in this browser preview and are never sent to Supabase.</p>
        </div>
      )}

      <header className="livestock-heading inventory-heading">
        <div>
          <h2>Inventory</h2>
          <p>Track stock from its source records. Balances include receipts, production, adjustments, use, and product sales.</p>
        </div>
        <Link className="button button-primary" to={`${pathPrefix}/new`}>
          <Plus size={18} aria-hidden="true" /> Add inventory item
        </Link>
      </header>

      <section className="livestock-summary inventory-summary" aria-label="Inventory summary">
        <p><strong>{activeItems.length}</strong><span>Active items</span></p>
        <p><strong>{lowStockCount}</strong><span>Below minimum</span></p>
        <p><strong>{zeroBalanceCount}</strong><span>Zero balance</span></p>
        <p><strong>{retiredCount}</strong><span>Retired</span></p>
      </section>

      {status === 'loading' ? (
        <section className="livestock-loading" aria-label="Loading inventory" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
        </section>
      ) : status === 'error' ? (
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Inventory could not be loaded</h3><p>{error}</p></div>
          <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
        </section>
      ) : items.length === 0 ? (
        <section className="livestock-empty">
          <span className="livestock-empty-icon" aria-hidden="true"><Boxes size={25} /></span>
          <h3>No inventory items yet</h3>
          <p>Add an item record to track its stock balance and movement history. Purchases, production, sales, and usage remain recorded in their own workflows.</p>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={17} aria-hidden="true" /> Add your first item
          </Link>
        </section>
      ) : (
        <section className="livestock-records inventory-records" aria-labelledby="inventory-records-heading">
          <div className="livestock-records-heading">
            <div>
              <h3 id="inventory-records-heading">Stocked items</h3>
              <p>{visibleItems.length} of {items.length} items</p>
            </div>
          </div>

          <div className="livestock-filters inventory-filters" aria-label="Search and filter inventory">
            <label className="livestock-search">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">Search inventory items</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, category, or unit"
              />
            </label>
            <label>
              <span className="sr-only">Filter by category</span>
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">All categories</option>
                {inventoryCategories.map((value) => (
                  <option value={value} key={value}>{inventoryCategoryLabels[value]}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by stock status</span>
              <select value={stockStatus} onChange={(event) => setStockStatus(event.target.value as '' | InventoryStockStatus)}>
                {stockFilters.map((filter) => (
                  <option value={filter.value} key={filter.value}>{filter.label}</option>
                ))}
              </select>
            </label>
            <label className="livestock-sort">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="sr-only">Sort inventory items</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value as InventorySort)}>
                <option value="name">Name A–Z</option>
                <option value="stock-low">Lowest balance</option>
                <option value="stock-high">Highest balance</option>
                <option value="updated">Recently updated</option>
              </select>
            </label>
          </div>

          {visibleItems.length === 0 ? (
            <div className="livestock-no-results" role="status">
              <h4>No items match those filters</h4>
              <p>Try a different search, category, or stock status.</p>
              <button className="text-link" type="button" onClick={clearFilters}>Clear filters</button>
            </div>
          ) : (
            <>
              <div className="livestock-table-wrap inventory-table-wrap">
                <table className="livestock-table inventory-table">
                  <caption className="sr-only">Inventory items and current stock balances</caption>
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Category</th>
                      <th scope="col">On hand</th>
                      <th scope="col">Minimum</th>
                      <th scope="col">Status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link className="inventory-item-link" to={`${pathPrefix}/${item.id}`}>
                            <strong>{item.name}</strong>
                            <span>{item.unit} base unit</span>
                          </Link>
                        </td>
                        <td>{inventoryCategoryLabels[item.category]}</td>
                        <td><strong className="inventory-quantity">{formatInventoryQuantity(item.quantityOnHand, item.unit)}</strong></td>
                        <td>{item.reorderLevel === null ? 'Not set' : formatInventoryQuantity(item.reorderLevel, item.unit)}</td>
                        <td><span className={`inventory-status inventory-status-${item.stockStatus}`}>{inventoryStockLabels[item.stockStatus]}</span></td>
                        <td><Link className="animal-open-link" to={`${pathPrefix}/${item.id}`}>View item</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="livestock-mobile-list inventory-mobile-list">
                {pageItems.map((item) => (
                  <li key={item.id}>
                    <Link to={`${pathPrefix}/${item.id}`}>
                      <span className="inventory-mobile-main">
                        <strong>{item.name}</strong>
                        <span>{inventoryCategoryLabels[item.category]} · {item.unit}</span>
                      </span>
                      <span className={`inventory-status inventory-status-${item.stockStatus}`}>{inventoryStockLabels[item.stockStatus]}</span>
                      <span className="inventory-mobile-balance">
                        <strong>{formatInventoryQuantity(item.quantityOnHand, item.unit)}</strong>
                        {item.reorderLevel !== null && <span>Minimum {formatInventoryQuantity(item.reorderLevel, item.unit)}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          {pageCount > 1 && (
            <nav className="livestock-pagination inventory-pagination" aria-label="Inventory item pagination">
              <span>Showing {firstItem}–{lastItem} of {visibleItems.length}</span>
              <div>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={page === 1}
                  onClick={() => setCurrentPage((value) => Math.max(1, value - 1))}
                >Previous</button>
                <span aria-current="page">Page {page} of {pageCount}</span>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={page === pageCount}
                  onClick={() => setCurrentPage((value) => Math.min(pageCount, value + 1))}
                >Next</button>
              </div>
            </nav>
          )}
        </section>
      )}
    </div>
  )
}
