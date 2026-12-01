import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadCsv, escapeCsv, getDateInTimeZone, isWithinDateRange } from './workflowUtils'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('workflow report utilities', () => {
  it('escapes CSV fields and includes nulls as empty values', () => {
    expect(escapeCsv('Farm "East", field')).toBe('"Farm ""East"", field"')
    expect(escapeCsv(null)).toBe('""')
  })

  it('includes both boundaries in report date filtering', () => {
    expect(isWithinDateRange('2026-11-01', '2026-11-01', '2026-11-30')).toBe(true)
    expect(isWithinDateRange('2026-12-01', '2026-11-01', '2026-11-30')).toBe(false)
    expect(isWithinDateRange('2026-11-15', '', '')).toBe(true)
  })

  it('uses the farm timezone when converting the current instant to a date', () => {
    const instant = new Date('2026-01-01T23:30:00.000Z')
    expect(getDateInTimeZone(instant, 'Asia/Tokyo')).toBe('2026-01-02')
    expect(getDateInTimeZone(instant, 'America/Los_Angeles')).toBe('2026-01-01')
  })

  it('creates a connected CSV download and delays object-URL revocation', () => {
    vi.useFakeTimers()
    const revokeObjectURL = vi.fn()
    const createObjectURL = vi.fn(() => 'blob:farmpro-report')
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const clickedLinks: HTMLAnchorElement[] = []
    let connectedAtClick = false
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clickedLinks.push(this)
      connectedAtClick = document.body.contains(this)
    })

    downloadCsv('farmpro-sales.csv', ['Customer'], [['Farm "East"']])

    expect(createObjectURL).toHaveBeenCalledOnce()
    const clickedLink = clickedLinks[0]
    if (!clickedLink) throw new Error('The CSV download link was not clicked.')
    expect(clickedLink.download).toBe('farmpro-sales.csv')
    expect(clickedLink.getAttribute('href')).toBe('blob:farmpro-report')
    expect(connectedAtClick).toBe(true)
    expect(document.body.contains(clickedLink)).toBe(false)
    expect(revokeObjectURL).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:farmpro-report')
  })
})
