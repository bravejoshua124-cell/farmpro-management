import { useEffect, useMemo, useState } from 'react'
import { Beef, CircleAlert, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLivestock } from './LivestockProvider'
import { animalDisplayName, formatLivestockDate, sortAnimals, speciesLabels, statusLabels } from './livestockUtils'
import { livestockSpecies } from './model/livestockTypes'

export function LivestockListPage() {
  const { animals, status, error, refresh, demoMode, pathPrefix } = useLivestock()
  const [search, setSearch] = useState('')
  const [species, setSpecies] = useState('')
  const [animalStatus, setAnimalStatus] = useState('')
  const [sortBy, setSortBy] = useState('recent')
  const [currentPage, setCurrentPage] = useState(1)

  const counts = useMemo(() => ({
    active: animals.filter((animal) => animal.status === 'active').length,
    sold: animals.filter((animal) => animal.status === 'sold').length,
    dead: animals.filter((animal) => animal.status === 'dead').length,
  }), [animals])

  const visibleAnimals = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    const filtered = animals.filter((animal) => {
      const matchesText = !term || [
        animal.name,
        animal.tagCode,
        speciesLabels[animal.species],
      ].some((value) => value?.toLocaleLowerCase().includes(term))
      return matchesText
        && (!species || animal.species === species)
        && (!animalStatus || animal.status === animalStatus)
    })
    return sortAnimals(filtered, sortBy)
  }, [animals, animalStatus, search, sortBy, species])

  useEffect(() => {
    setCurrentPage(1)
  }, [animalStatus, search, sortBy, species])

  const pageSize = 50
  const pageCount = Math.max(1, Math.ceil(visibleAnimals.length / pageSize))
  const page = Math.min(currentPage, pageCount)
  const pageAnimals = visibleAnimals.slice((page - 1) * pageSize, page * pageSize)
  const firstItem = visibleAnimals.length ? (page - 1) * pageSize + 1 : 0
  const lastItem = Math.min(page * pageSize, visibleAnimals.length)

  const clearFilters = () => {
    setSearch('')
    setSpecies('')
    setAnimalStatus('')
    setSortBy('recent')
  }

  return (
    <div className="livestock-page">
      {demoMode && (
        <div className="livestock-demo-banner" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <p><strong>Development demo data.</strong> These fictional animal records stay in this browser preview and are never sent to Supabase.</p>
        </div>
      )}

      <header className="livestock-heading">
        <div>
          <h2>Livestock</h2>
          <p>Register and keep track of each individually identified animal on your farm.</p>
        </div>
        <Link className="button button-primary" to={`${pathPrefix}/new`}>
          <Plus size={18} aria-hidden="true" /> Register animal
        </Link>
      </header>

      {status === 'loading' ? (
        <section className="livestock-loading" aria-label="Loading livestock records" aria-live="polite">
          <span className="livestock-skeleton livestock-skeleton-wide" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
          <span className="livestock-skeleton" />
        </section>
      ) : status === 'error' ? (
        <section className="livestock-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <div><h3>Livestock records are unavailable</h3><p>{error}</p></div>
          <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
        </section>
      ) : animals.length === 0 ? (
        <section className="livestock-empty">
          <span className="livestock-empty-icon" aria-hidden="true"><Beef size={25} /></span>
          <h3>No livestock registered yet</h3>
          <p>Start a record for an individually identified pig, cow, goat, sheep, or other animal.</p>
          <Link className="button button-primary" to={`${pathPrefix}/new`}>
            <Plus size={17} aria-hidden="true" /> Register your first animal
          </Link>
        </section>
      ) : (
        <>
          <section className="livestock-summary" aria-label="Livestock summary">
            <p><strong>{animals.length}</strong><span>Registered</span></p>
            <p><strong>{counts.active}</strong><span>Active</span></p>
            <p><strong>{counts.sold}</strong><span>Sold</span></p>
            <p><strong>{counts.dead}</strong><span>Deceased</span></p>
          </section>

          <section className="livestock-records" aria-labelledby="livestock-records-heading">
            <div className="livestock-records-heading">
              <div>
                <h3 id="livestock-records-heading">Animal records</h3>
                <p>{visibleAnimals.length} of {animals.length} animals</p>
              </div>
            </div>

            <div className="livestock-filters" aria-label="Search and filter livestock">
              <label className="livestock-search">
                <Search size={17} aria-hidden="true" />
                <span className="sr-only">Search animals</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name or tag"
                />
              </label>
              <label>
                <span className="sr-only">Filter by species</span>
                <select value={species} onChange={(event) => setSpecies(event.target.value)}>
                  <option value="">All species</option>
                  {livestockSpecies.map((item) => <option key={item} value={item}>{speciesLabels[item]}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Filter by status</span>
                <select value={animalStatus} onChange={(event) => setAnimalStatus(event.target.value)}>
                  <option value="">All statuses</option>
                  <option value="active">{statusLabels.active}</option>
                  <option value="sold">{statusLabels.sold}</option>
                  <option value="dead">{statusLabels.dead}</option>
                </select>
              </label>
              <label className="livestock-sort">
                <SlidersHorizontal size={16} aria-hidden="true" />
                <span className="sr-only">Sort animals</span>
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                  <option value="recent">Recently acquired</option>
                  <option value="oldest">Oldest acquisition</option>
                  <option value="name">Name A–Z</option>
                </select>
              </label>
            </div>

            {visibleAnimals.length === 0 ? (
              <div className="livestock-no-results" role="status">
                <h4>No animals match those filters</h4>
                <p>Try a different name, tag, species, or status.</p>
                <button className="text-link" type="button" onClick={clearFilters}>Clear filters</button>
              </div>
            ) : (
              <>
                <div className="livestock-table-wrap">
                  <table className="livestock-table">
                    <caption className="sr-only">Registered livestock and current status</caption>
                    <thead>
                      <tr><th scope="col">Animal</th><th scope="col">Species</th><th scope="col">Sex</th><th scope="col">Acquired</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
                    </thead>
                    <tbody>
                      {pageAnimals.map((animal) => (
                        <tr key={animal.id}>
                          <td>
                            <Link className="animal-record-link" to={`${pathPrefix}/${animal.id}`}>
                              <strong>{animalDisplayName(animal)}</strong>
                              <span>{animal.tagCode || 'No tag recorded'}</span>
                            </Link>
                          </td>
                          <td>{speciesLabels[animal.species]}</td>
                          <td>{animal.sex ? animal.sex[0].toUpperCase() + animal.sex.slice(1) : 'Not recorded'}</td>
                          <td>{formatLivestockDate(animal.acquiredOn)}</td>
                          <td><span className={`animal-status animal-status-${animal.status}`}>{statusLabels[animal.status]}</span></td>
                          <td><Link className="animal-open-link" to={`${pathPrefix}/${animal.id}`}>View</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="livestock-mobile-list">
                  {pageAnimals.map((animal) => (
                    <li key={animal.id}>
                      <Link to={`${pathPrefix}/${animal.id}`}>
                        <span className="animal-mobile-main">
                          <strong>{animalDisplayName(animal)}</strong>
                          <span>{[animal.tagCode || 'No tag', speciesLabels[animal.species], animal.sex || 'Sex not recorded'].join(' · ')}</span>
                        </span>
                        <span className={`animal-status animal-status-${animal.status}`}>{statusLabels[animal.status]}</span>
                        <span className="animal-mobile-date">Acquired {formatLivestockDate(animal.acquiredOn)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {pageCount > 1 && (
              <nav className="livestock-pagination" aria-label="Animal list pagination">
                <span>Showing {firstItem}–{lastItem} of {visibleAnimals.length}</span>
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
