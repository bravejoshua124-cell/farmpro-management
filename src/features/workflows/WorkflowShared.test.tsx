import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkflowValidationSummary } from './WorkflowShared'

afterEach(cleanup)

describe('workflow validation summary', () => {
  it('focuses an actionable summary that links to invalid fields', () => {
    render(
      <>
        <WorkflowValidationSummary
          items={[{ id: 'expense-amount', label: 'Amount', message: 'Enter a positive amount.' }]}
          title="Review these fields before recording."
          visible
        />
        <input id="expense-amount" />
      </>,
    )

    const summary = screen.getByRole('alert')
    expect(document.activeElement).toBe(summary)
    expect(screen.getByRole('link', { name: 'Amount: Enter a positive amount.' }).getAttribute('href'))
      .toBe('#expense-amount')
  })

  it('does not render a summary when there are no visible errors', () => {
    render(
      <WorkflowValidationSummary
        items={[{ id: 'expense-amount', label: 'Amount', message: undefined }]}
        title="Review these fields before recording."
        visible
      />,
    )

    expect(screen.queryByRole('alert')).toBeNull()
  })
})
