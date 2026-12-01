import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, Egg, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { usePoultry } from './PoultryProvider'
import {
  displayBatchName,
  formatBirdCount,
  formatPoultryDate,
  getPoultryStatus,
  poultryPurposeLabels,
  poultrySpeciesLabels,
  poultryStatusLabel,
  sortPoultryBatches,
  type PoultrySort,
} from './poultryUtils'
import { poultryPurposes, poultrySpecies } from './model/poultryTypes'

export function PoultryListPage() {
  const { batches, status, error, refresh, demoMode, pathPrefix } = usePoultry()
  const [search, setSearch] = useState('')
  const [species, setSpecies] = useState('')
  const [purpose, setPurpose] = useState('')
  const [batchStatus, setBatchStatus] = useState('')
  const [sortBy, setSortBy] = useState<PoultrySort>('recent')
  const [currentPage, setCurrentPage] = useState(1)

  const currentBirds = useMemo(
    () => batches.reduce((total, batch) => total + batch.currentCount, 0),
    [batches],
  )
  const activeBatches = batches.filter((batch) => batch.currentCount > 0).length
  const depletedBatches = batches.length - activeBatches

  const visibleBatches = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    const filtered = batches.filter((batch) => {
      const currentStatus = getPoultryStatus(batch.currentCount)
      const matchesText = !term || [
        batch.batchName,
        poultrySpeciesLabels[batch.species],
        poultryPurposeLabels[batch.purpose],
      ].some((value) => value?.toLocaleLowerCase().includes(term))
      return matchesText
        && (!species || batch.species === species)
        && (!purpose || batch.purpose === purpose)
        && (!batchStatus || currentStatus === batchStatus)
    })
    return sortPoultryBatches(filtered, sortBy)
  }, [batchStatus, batches, purpose, search, sortBy, species])

  useEffect(() => setCurrentPage(1), [batchStatus, purpose, search, sortBy, species])

  const pageSize = 50
  const pageCount = Math.max(1, Math.ceil(visibleBatches.length / pageSize))
  const page = Math.min(currentPage, pageCount)
  const pageBatches = visibleBatches.slice((page - 1) * pageSize, page * pageSize)
  const firstItem = visibleBatches.length ? (page - 1) * pageSize + 1 : 0
  const lastItem = Math.min(page * pageSize, visibleBatches.length)

  const clearFilters = () => {
    setSearch('')
    setSpecies('')
    setPurpose('')
    setBatchStatus('')
    setSortBy('recent')
  }

  return (
    <div className="poultry-page livestock-page">
      {demoMode && (
        <div className="poultry-demo-banner livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional flock records stay in this browser preview and are never sent to Supabase.</p>
        </div>
      )}

      <header className="poultry-heading livestock-heading">
        <div>
          <h2>Poultry</h2>
          <p>Manage flock batches and keep each bird-count change in the record.</p>
        </div>
        <Link className="button button-primary" to={`${pathPrefix}/new`}>
          <Plus size={18} aria-hidden="true" /> Register batch
        </Link>
      </header>

      {status === 'loading' ? (
        <section className="poultry-loading livestock-loading" aria-label="Loading poultry batches" aria-live="polite">
          <span className="poultry-skeleton livestock-skeleton poultry-skeleton-wide" />
          <span className="poultry-skeleton livestock-skeleton" />
          <span className="poultry-skeleton livestock-skeleton" />
          <span className="poultry-skeleton livestock-skeleton" />
        </section>
      ) : status === 'error' ? (
        <section className="poultry-error livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Poultry records are unavailable</h3><p>{error}</p></div>
          <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
        </section>
      ) : batches.length === 0 ? (
        <section className="poultry-empty livestock-empty">
          <span className="poultry-empty-icon livestock-empty-icon" aria-hidden="true"><Egg size={25} /></span>
          <h3>No poultry batches yet</h3>
          <p>Start a batch record with its type, purpose, acquisition date, and starting bird count.</p>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={17} aria-hidden="true" /> Register your first batch
          </Link>
        </section>
      ) : (
        <>
          <section className="poultry-summary livestock-summary" aria-label="Poultry summary">
            <p><strong>{batches.length}</strong><span>Registered batches</span></p>
            <p><strong>{formatBirdCount(currentBirds)}</strong><span>Current birds</span></p>
            <p><strong>{activeBatches}</strong><span>In flock</span></p>
            <p><strong>{depletedBatches}</strong><span>Depleted</span></p>
          </section>

          <section className="poultry-records livestock-records" aria-labelledby="poultry-records-heading">
            <div className="poultry-records-heading livestock-records-heading">
              <div>
                <h3 id="poultry-records-heading">Batch records</h3>
                <p>{visibleBatches.length} of {batches.length} batches</p>
              </div>
            </div>

            <div className="poultry-filters livestock-filters" aria-label="Search and filter poultry batches">
              <label className="poultry-search livestock-search">
                <Search size={17} aria-hidden="true" />
                <span className="sr-only">Search poultry batches</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search batch, type, or purpose"
                />
              </label>
              <label>
                <span className="sr-only">Filter by poultry type</span>
                <select value={species} onChange={(event) => setSpecies(event.target.value)}>
                  <option value="">All poultry types</option>
                  {poultrySpecies.map((item) => <option key={item} value={item}>{poultrySpeciesLabels[item]}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Filter by purpose</span>
                <select value={purpose} onChange={(event) => setPurpose(event.target.value)}>
                  <option value="">All purposes</option>
                  {poultryPurposes.map((item) => <option key={item} value={item}>{poultryPurposeLabels[item]}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Filter by flock status</span>
                <select value={batchStatus} onChange={(event) => setBatchStatus(event.target.value)}>
                  <option value="">All statuses</option>
                  <option value="in-flock">In flock</option>
                  <option value="depleted">Depleted</option>
                </select>
              </label>
              <label className="poultry-sort livestock-sort">
                <SlidersHorizontal size={16} aria-hidden="true" />
                <span className="sr-only">Sort poultry batches</span>
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value as PoultrySort)}>
                  <option value="recent">Recently acquired</option>
                  <option value="oldest">Oldest acquisition</option>
                  <option value="count-high">Most birds</option>
                  <option value="name">Batch name A–Z</option>
                </select>
              </label>
            </div>

            {visibleBatches.length === 0 ? (
              <div className="poultry-no-results" role="status">
                <h4>No batches match those filters</h4>
                <p>Try a different batch name, poultry type, purpose, or status.</p>
                <button className="text-link" type="button" onClick={clearFilters}>Clear filters</button>
              </div>
            ) : (
              <>
                <div className="poultry-table-wrap livestock-table-wrap">
                    <table className="poultry-table livestock-table">
                    <caption className="sr-only">Poultry batches and derived current bird counts</caption>
                    <thead>
                      <tr>
                        <th scope="col">Batch</th>
                        <th scope="col">Type</th>
                        <th scope="col">Purpose</th>
                        <th scope="col">Acquired</th>
                        <th scope="col">Initial birds</th>
                        <th scope="col">Current birds</th>
                        <th scope="col">Status</th>
                        <th scope="col"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageBatches.map((batch) => {
                        const batchStatusValue = getPoultryStatus(batch.currentCount)
                        return (
                          <tr key={batch.id}>
                            <td>
                              <Link className="poultry-record-link" to={`${pathPrefix}/${batch.id}`}>
                                <strong>{displayBatchName(batch)}</strong>
                                {batch.batchName && <span>{poultrySpeciesLabels[batch.species]} batch</span>}
                              </Link>
                            </td>
                            <td>{poultrySpeciesLabels[batch.species]}</td>
                            <td>{poultryPurposeLabels[batch.purpose]}</td>
                            <td>{formatPoultryDate(batch.acquiredOn)}</td>
                            <td>{formatBirdCount(batch.initialCount)}</td>
                            <td><strong className="poultry-count">{formatBirdCount(batch.currentCount)}</strong></td>
                            <td><span className={`poultry-status poultry-status-${batchStatusValue}`}>{poultryStatusLabel(batchStatusValue)}</span></td>
                            <td><Link className="poultry-open-link" to={`${pathPrefix}/${batch.id}`}>View</Link></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <ul className="poultry-mobile-list livestock-mobile-list">
                  {pageBatches.map((batch) => {
                    const batchStatusValue = getPoultryStatus(batch.currentCount)
                    return (
                      <li key={batch.id}>
                        <Link to={`${pathPrefix}/${batch.id}`}>
                          <span className="poultry-mobile-main">
                            <strong>{displayBatchName(batch)}</strong>
                            <span>{poultrySpeciesLabels[batch.species]} · {poultryPurposeLabels[batch.purpose]}</span>
                          </span>
                          <span className={`poultry-status poultry-status-${batchStatusValue}`}>{poultryStatusLabel(batchStatusValue)}</span>
                          <span className="poultry-mobile-count">
                            <strong>{formatBirdCount(batch.currentCount)}</strong> of {formatBirdCount(batch.initialCount)} starting birds
                          </span>
                          <span className="poultry-mobile-date">Acquired {formatPoultryDate(batch.acquiredOn)}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}

            {pageCount > 1 && (
              <nav className="poultry-pagination livestock-pagination" aria-label="Poultry batch pagination">
                <span>Showing {firstItem}–{lastItem} of {visibleBatches.length}</span>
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
        </>
      )}
    </div>
  )
}
