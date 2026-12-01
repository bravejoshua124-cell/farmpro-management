import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, Edit3, Info, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { getInventoryErrorMessage } from './data/inventoryApi'
import { useInventory } from './InventoryProvider'
import type { InventoryMovement, InventoryMovementType } from './model/inventoryTypes'
import {
  formatInventoryDate,
  formatInventoryQuantity,
  inventoryCategoryLabels,
  inventoryMovementLabels,
  inventoryStockLabels,
  sortInventoryMovements,
} from './inventoryUtils'

const movementTypes: { value: '' | InventoryMovementType; label: string }[] = [
  { value: '', label: 'All movement types' },
  { value: 'receipt', label: 'Purchase receipts' },
  { value: 'production', label: 'Production' },
  { value: 'adjustment', label: 'Adjustments' },
  { value: 'consumption', label: 'Stock use' },
  { value: 'sale', label: 'Product sales' },
]
const pageSize = 10

function StockMovementList({
  movements,
  itemId,
  unit,
  isActive,
  pathPrefix,
}: {
  movements: InventoryMovement[]
  itemId: string
  unit: string
  isActive: boolean
  pathPrefix: string
}) {
  const [type, setType] = useState<'' | InventoryMovementType>('')
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [currentPage, setCurrentPage] = useState(1)

  const visibleMovements = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    const filtered = movements.filter((movement) => (
      (!type || movement.type === type)
      && (!term || [movement.sourceLabel, movement.details, inventoryMovementLabels[movement.type]]
        .some((value) => value?.toLocaleLowerCase().includes(term)))
    ))
    return sortInventoryMovements(filtered, sortOrder === 'oldest')
  }, [movements, search, sortOrder, type])

  useEffect(() => setCurrentPage(1), [search, sortOrder, type])

  const pageCount = Math.max(1, Math.ceil(visibleMovements.length / pageSize))
  const page = Math.min(currentPage, pageCount)
  const pageMovements = visibleMovements.slice((page - 1) * pageSize, page * pageSize)
  const firstItem = visibleMovements.length ? (page - 1) * pageSize + 1 : 0
  const lastItem = Math.min(page * pageSize, visibleMovements.length)
  const reversedAdjustments = new Set(
    movements.map((movement) => movement.reversesAdjustmentId).filter((id): id is string => Boolean(id)),
  )

  return (
    <section className="animal-history-section inventory-history-section" aria-labelledby="inventory-history-heading">
      <header className="inventory-history-heading">
        <div>
          <h3 id="inventory-history-heading">Stock movement history</h3>
          <p>Read-only entries from purchase, production, use, sale, and adjustment records.</p>
        </div>
        <span>{movements.length} {movements.length === 1 ? 'movement' : 'movements'}</span>
      </header>

      {movements.length > 0 && (
        <div className="livestock-filters inventory-history-filters" aria-label="Filter stock movement history">
          <label className="livestock-search">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">Search movement history</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search reference, source, or reason"
            />
          </label>
          <label>
            <span className="sr-only">Filter by movement type</span>
            <select value={type} onChange={(event) => setType(event.target.value as '' | InventoryMovementType)}>
              {movementTypes.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="livestock-sort">
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span className="sr-only">Sort movement history</span>
            <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as 'newest' | 'oldest')}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>
      )}

      {movements.length === 0 ? (
        <p className="livestock-history-empty">No stock movements have been recorded for this item.</p>
      ) : visibleMovements.length === 0 ? (
        <div className="livestock-no-results" role="status">
          <h4>No movements match those filters</h4>
          <p>Try a different search or movement type.</p>
          <button className="text-link" type="button" onClick={() => { setSearch(''); setType('') }}>Clear filters</button>
        </div>
      ) : (
        <ol className="animal-history-list inventory-movement-list">
          {pageMovements.map((movement) => {
            const canReverse = isActive
              && movement.type === 'adjustment'
              && movement.reversesAdjustmentId === null
              && !reversedAdjustments.has(movement.id)
            return (
              <li key={movement.id}>
                <span className={`inventory-movement-mark inventory-movement-mark-${movement.quantityDelta < 0 ? 'decrease' : 'increase'}`} aria-hidden="true" />
                <div className="inventory-movement-copy">
                  <div className="inventory-movement-title">
                    <strong>{movement.sourceLabel}</strong>
                    <time dateTime={movement.date}>{formatInventoryDate(movement.date)}</time>
                  </div>
                  <span>{inventoryMovementLabels[movement.type]}</span>
                  {movement.details && <p>{movement.details}</p>}
                  {movement.reversesAdjustmentId && <span className="inventory-reversal-note">Reverses an earlier adjustment</span>}
                  {canReverse && (
                    <Link
                      className="inventory-reverse-link"
                      to={`${pathPrefix}/${itemId}/adjust?reverses=${encodeURIComponent(movement.id)}`}
                    >
                      Reverse this adjustment
                    </Link>
                  )}
                </div>
                <strong className={`inventory-movement-quantity${movement.quantityDelta < 0 ? ' inventory-quantity-negative' : ' inventory-quantity-positive'}`}>
                  {movement.quantityDelta > 0 ? '+' : ''}{formatInventoryQuantity(movement.quantityDelta, unit)}
                </strong>
              </li>
            )
          })}
        </ol>
      )}

      {pageCount > 1 && (
        <nav className="livestock-pagination inventory-history-pagination" aria-label="Stock history pagination">
          <span>Showing {firstItem}–{lastItem} of {visibleMovements.length}</span>
          <div>
            <button className="button button-secondary" type="button" disabled={page === 1} onClick={() => setCurrentPage((value) => Math.max(1, value - 1))}>Previous</button>
            <span aria-current="page">Page {page} of {pageCount}</span>
            <button className="button button-secondary" type="button" disabled={page === pageCount} onClick={() => setCurrentPage((value) => Math.min(pageCount, value + 1))}>Next</button>
          </div>
        </nav>
      )}
    </section>
  )
}

export function InventoryItemProfilePage() {
  const { itemId } = useParams()
  const { items, status, error, refresh, demoMode, getHistory, retireItem, pathPrefix } = useInventory()
  const item = itemId ? items.find((record) => record.id === itemId) : undefined
  const [history, setHistory] = useState<{ movements: InventoryMovement[]; hasHistory: boolean } | null>(null)
  const [historyStatus, setHistoryStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyKey, setHistoryKey] = useState(0)
  const [retireDialogOpen, setRetireDialogOpen] = useState(false)
  const [retireError, setRetireError] = useState<string | null>(null)
  const [retiring, setRetiring] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!itemId || !item || status !== 'ready') return
    let active = true
    setHistoryStatus('loading')
    setHistoryError(null)
    void getHistory(itemId)
      .then((records) => {
        if (!active) return
        setHistory(records)
        setHistoryStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setHistoryError(getInventoryErrorMessage(cause))
        setHistoryStatus('error')
      })
    return () => {
      active = false
    }
  }, [getHistory, historyKey, item, itemId, status])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (retireDialogOpen && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      dialog.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus()
    } else if (!retireDialogOpen && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [retireDialogOpen])

  const retryHistory = useCallback(() => setHistoryKey((key) => key + 1), [])

  const confirmRetirement = async () => {
    if (!item || retiring) return
    setRetireError(null)
    setRetiring(true)
    try {
      await retireItem(item.id)
      setRetireDialogOpen(false)
    } catch (cause) {
      setRetireError(getInventoryErrorMessage(cause))
    } finally {
      setRetiring(false)
    }
  }

  const closeRetirement = () => {
    if (retiring) return
    setRetireDialogOpen(false)
    setRetireError(null)
  }

  if (status === 'loading') {
    return <div className="inventory-page livestock-page"><div className="livestock-loading" aria-label="Loading inventory item"><span className="livestock-skeleton livestock-skeleton-wide" /></div></div>
  }
  if (status === 'error') {
    return <div className="inventory-page livestock-page"><div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><h3>Inventory could not be loaded</h3><p>{error}</p></div><button className="button button-secondary" type="button" onClick={refresh}>Try again</button></div></div>
  }
  if (!item || !itemId) {
    return <div className="inventory-page livestock-page"><div className="livestock-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><p>This inventory item could not be found.</p><Link className="button button-secondary" to={pathPrefix}>Back to inventory</Link></div></div>
  }

  return (
    <div className="inventory-page livestock-page inventory-profile-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional records stay in this browser preview and are never sent to Supabase.</p>
        </div>
      )}

      <div className="inventory-profile-title">
        <div>
          <Link className="livestock-back-link" to={pathPrefix}><ArrowLeft size={17} aria-hidden="true" /> Back to inventory</Link>
          <h2>{item.name}</h2>
          <p>{inventoryCategoryLabels[item.category]} · {item.unit} base unit</p>
        </div>
        <span className={`inventory-status inventory-status-${item.stockStatus}`}>{inventoryStockLabels[item.stockStatus]}</span>
      </div>

      <nav className="animal-profile-actions inventory-profile-actions" aria-label="Inventory item actions">
        <Link className="button button-secondary" to={`${pathPrefix}/${item.id}/edit`}><Edit3 size={17} aria-hidden="true" /> Edit item</Link>
        {item.isActive && <Link className="button button-secondary" to={`${pathPrefix}/${item.id}/adjust`}><Plus size={17} aria-hidden="true" /> Adjust stock</Link>}
        {item.isActive && item.category !== 'medicine' && item.quantityOnHand > 0 && (
          <Link className="button button-primary" to={`${pathPrefix}/${item.id}/consume`}><Info size={17} aria-hidden="true" /> Record stock use</Link>
        )}
        {item.isActive && item.quantityOnHand === 0 && (
          <button className="button button-danger-secondary" type="button" onClick={() => { setRetireError(null); setRetireDialogOpen(true) }}>Retire item</button>
        )}
      </nav>

      <section className="animal-facts inventory-item-facts" aria-label="Inventory item details">
        <dl className="animal-facts-grid inventory-item-facts-grid">
          <div><dt>Current balance</dt><dd>{formatInventoryQuantity(item.quantityOnHand, item.unit)}</dd></div>
          <div><dt>Minimum stock</dt><dd>{item.reorderLevel === null ? 'Not set' : formatInventoryQuantity(item.reorderLevel, item.unit)}</dd></div>
          <div><dt>Category</dt><dd>{inventoryCategoryLabels[item.category]}</dd></div>
          <div><dt>Item status</dt><dd>{item.isActive ? 'Active' : 'Retired'}</dd></div>
        </dl>
        {item.stockStatus === 'low' && (
          <p className="inventory-status-note"><Info size={16} aria-hidden="true" /> Current stock is below the configured minimum level.</p>
        )}
        {item.isActive && item.quantityOnHand > 0 && (
          <p className="inventory-status-note"><Info size={16} aria-hidden="true" /> Retire this item only after its authoritative stock balance reaches zero.</p>
        )}
        {item.category === 'medicine' && item.isActive && (
          <p className="inventory-status-note"><Info size={16} aria-hidden="true" /> Medicine use must be recorded with a treatment or vaccination; standalone stock use is unavailable here.</p>
        )}
      </section>

      {historyStatus === 'loading' && (
        <section className="livestock-loading" aria-label="Loading inventory movement history" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
        </section>
      )}
      {historyStatus === 'error' && (
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Stock history is unavailable</h3><p>{historyError}</p></div>
          <button className="button button-secondary" type="button" onClick={retryHistory}>Try again</button>
        </section>
      )}
      {historyStatus === 'ready' && history && (
        <>
          <StockMovementList movements={history.movements} itemId={item.id} unit={item.unit} isActive={item.isActive} pathPrefix={pathPrefix} />
          {!history.hasHistory && (
            <p className="inventory-history-footnote"><Info size={15} aria-hidden="true" /> This item has no movement or health history yet. Its current balance is zero.</p>
          )}
        </>
      )}

      <dialog
        ref={dialogRef}
        className="inventory-confirm-dialog"
        aria-labelledby="inventory-retire-title"
        onCancel={(event) => {
          event.preventDefault()
          closeRetirement()
        }}
      >
        <div className="inventory-dialog-content">
          <span className="inventory-dialog-icon inventory-dialog-icon-danger" aria-hidden="true"><X size={21} /></span>
          <h3 id="inventory-retire-title">Retire this inventory item?</h3>
          <p><strong>{item.name}</strong> will remain visible with its history but will no longer be available for new stock operations. Retirement cannot be reversed after history exists.</p>
          <dl className="poultry-confirm-summary">
            <div><dt>Current balance</dt><dd>{formatInventoryQuantity(item.quantityOnHand, item.unit)}</dd></div>
            <div><dt>Requirement</dt><dd>Stock must be zero</dd></div>
          </dl>
          {retireError && <p className="poultry-dialog-error" role="alert">{retireError}</p>}
          <div className="poultry-dialog-actions">
            <button className="button button-secondary" type="button" disabled={retiring} onClick={closeRetirement} data-initial-focus>Cancel</button>
            <button className="button button-danger" type="button" disabled={retiring} onClick={() => void confirmRetirement()}>
              {retiring ? 'Retiring…' : 'Retire item'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}
