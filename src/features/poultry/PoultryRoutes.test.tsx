import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../app/providers/AuthProvider'
import { ThemeProvider } from '../../app/providers/ThemeProvider'
import { DemoFarmProvider } from '../dashboard/demo/DemoFarmProvider'
import { DemoLivestockProvider } from '../livestock/demo/DemoLivestockProvider'
import { DemoPoultryProvider } from './demo/DemoPoultryProvider'
import { PoultryRoutes } from './PoultryRoutes'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo/poultry')
})

function renderPoultry(path = '/dashboard-demo/poultry') {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <DemoFarmProvider>
            <DemoLivestockProvider>
              <DemoPoultryProvider>
                <Routes>
                  <Route
                    path="/dashboard-demo/poultry/*"
                    element={<PoultryRoutes demoMode pathPrefix="/dashboard-demo/poultry" />}
                  />
                </Routes>
              </DemoPoultryProvider>
            </DemoLivestockProvider>
          </DemoFarmProvider>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  )
}

describe('poultry module', () => {
  it('shows derived batch summaries and filters poultry records', async () => {
    const user = userEvent.setup()
    renderPoultry()

    expect(await screen.findByRole('heading', { name: 'Poultry' })).toBeTruthy()
    expect(within(screen.getByLabelText('Poultry summary')).getByText('386')).toBeTruthy()
    const table = screen.getByRole('table', { name: 'Poultry batches and derived current bird counts' })
    expect(within(table).getByText('Layer house · Cycle 04')).toBeTruthy()

    await user.type(screen.getByRole('searchbox', { name: 'Search poultry batches' }), 'Meat flock')
    expect(within(table).getByText('Meat flock · Cycle 07')).toBeTruthy()
    expect(within(table).queryByText('Layer house · Cycle 04')).toBeNull()

    await user.clear(screen.getByRole('searchbox', { name: 'Search poultry batches' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by purpose' }), 'eggs')
    expect(within(table).getByText('Layer house · Cycle 04')).toBeTruthy()
    expect(within(table).queryByText('Meat flock · Cycle 07')).toBeNull()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by purpose' }), '')
    await user.type(screen.getByRole('searchbox', { name: 'Search poultry batches' }), 'no such batch')
    expect(await screen.findByText('No batches match those filters')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(within(screen.getByRole('table')).getByText('Layer house · Cycle 04')).toBeTruthy()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort poultry batches' }), 'name')
    expect(within(screen.getByRole('table')).getAllByRole('row')[1].textContent).toContain('Layer house · Cycle 04')
  })

  it('registers and edits a batch while keeping starting counts as whole positive birds', async () => {
    const user = userEvent.setup()
    renderPoultry('/dashboard-demo/poultry/new')

    await user.click(screen.getByRole('button', { name: 'Save batch' }))
    expect(await screen.findByText('Review these fields before saving:')).toBeTruthy()
    expect(screen.getByText('Poultry type: Choose a poultry type.')).toBeTruthy()

    await user.selectOptions(screen.getByLabelText(/Poultry type/), 'duck')
    await user.selectOptions(screen.getByLabelText(/Batch purpose/), 'meat')
    await user.type(screen.getByLabelText('Batch name or reference'), 'Weekend flock')
    await user.type(screen.getByLabelText(/Initial bird count/), '20')
    await user.click(screen.getByRole('button', { name: 'Save batch' }))

    expect(await screen.findByRole('heading', { name: 'Weekend flock' })).toBeTruthy()
    expect(within(screen.getByLabelText('Batch bird counts')).getAllByText('20', { selector: 'strong' })).toHaveLength(2)

    await user.click(screen.getByRole('link', { name: 'Edit batch' }))
    const countField = await screen.findByLabelText(/Initial bird count/)
    await user.clear(countField)
    await user.type(countField, '24')
    await user.click(screen.getByRole('button', { name: 'Save batch' }))
    expect(await screen.findByRole('heading', { name: 'Weekend flock' })).toBeTruthy()
    expect(within(screen.getByLabelText('Batch bird counts')).getAllByText('24', { selector: 'strong' })).toHaveLength(2)
  })

  it('locks the initial count after flock events or sales exist', async () => {
    renderPoultry('/dashboard-demo/poultry/demo-poultry-layers-04/edit')

    expect(await screen.findByRole('heading', { name: 'Edit poultry batch' })).toBeTruthy()
    const countField = screen.getByLabelText(/Initial bird count/)
    expect(countField.hasAttribute('readonly')).toBe(true)
    expect(screen.getByText(/Bird-count history or sales already exist/)).toBeTruthy()
  })

  it('rejects a negative projected count and records a confirmed permanent event', async () => {
    const user = userEvent.setup()
    renderPoultry('/dashboard-demo/poultry/demo-poultry-meat-07/events/new')

    const quantity = await screen.findByLabelText(/Bird count/)
    await user.clear(quantity)
    await user.type(quantity, '139')
    await user.click(screen.getByRole('button', { name: 'Review event' }))
    expect(await screen.findAllByText(/cannot reduce the current bird count below zero/)).toHaveLength(2)
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.clear(quantity)
    await user.type(quantity, '1')
    await user.click(screen.getByRole('button', { name: 'Review event' }))
    const dialog = await screen.findByRole('dialog', { name: 'Record this permanent event?' })
    expect(within(dialog).getByText('-1')).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Record event' }))

    expect(await screen.findByRole('heading', { name: 'Meat flock · Cycle 07' })).toBeTruthy()
    expect(screen.getByText('137', { selector: 'strong' })).toBeTruthy()
    expect(await screen.findAllByText('Birds lost')).toHaveLength(2)
  })

  it('requires a reason for count adjustments and allows cancelling confirmation', async () => {
    const user = userEvent.setup()
    renderPoultry('/dashboard-demo/poultry/demo-poultry-layers-04/events/new')

    await screen.findByRole('heading', { name: 'Record flock event' })
    await user.selectOptions(screen.getByLabelText(/Event type/), 'adjustment')
    await user.type(screen.getByLabelText(/Bird count/), '1')
    await user.click(screen.getByRole('button', { name: 'Review event' }))
    expect(await screen.findByText('Enter a reason for this count adjustment.')).toBeTruthy()

    await user.type(screen.getByLabelText(/Reason/), 'Corrected after a manual recount')
    await user.click(screen.getByRole('button', { name: 'Review event' }))
    const dialog = await screen.findByRole('dialog', { name: 'Record this permanent event?' })
    expect(within(dialog).getByText('Corrected after a manual recount')).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows a real empty state for an empty local preview', async () => {
    window.history.pushState({}, '', '/dashboard-demo/poultry?scenario=empty-poultry')
    renderPoultry('/dashboard-demo/poultry?scenario=empty-poultry')

    expect(await screen.findByRole('heading', { name: 'No poultry batches yet' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Register your first batch' })).toBeTruthy()
  })
})
