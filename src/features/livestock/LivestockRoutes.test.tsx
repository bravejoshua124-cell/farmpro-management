import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../app/providers/AuthProvider'
import { ThemeProvider } from '../../app/providers/ThemeProvider'
import { DemoFarmProvider } from '../dashboard/demo/DemoFarmProvider'
import { DemoLivestockProvider } from './demo/DemoLivestockProvider'
import { LivestockRoutes } from './LivestockRoutes'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo/livestock')
})

function renderLivestock(path = '/dashboard-demo/livestock') {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <DemoFarmProvider>
            <DemoLivestockProvider>
              <Routes>
                <Route
                  path="/dashboard-demo/livestock/*"
                  element={<LivestockRoutes demoMode pathPrefix="/dashboard-demo/livestock" />}
                />
              </Routes>
            </DemoLivestockProvider>
          </DemoFarmProvider>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  )
}

describe('livestock module', () => {
  it('shows calculated summaries and filters animal records', async () => {
    const user = userEvent.setup()
    renderLivestock()

    expect(await screen.findByRole('heading', { name: 'Livestock' })).toBeTruthy()
    expect(screen.getByText('Registered')).toBeTruthy()
    expect(within(screen.getByLabelText('Livestock summary')).getByText('Deceased')).toBeTruthy()

    await user.type(screen.getByRole('searchbox', { name: 'Search animals' }), 'Malaika')
    const table = screen.getByRole('table')
    expect(within(table).getByText('Malaika')).toBeTruthy()
    expect(within(table).queryByText('Copper')).toBeNull()

    await user.clear(screen.getByRole('searchbox', { name: 'Search animals' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by species' }), 'pig')
    expect(within(table).getByText('Copper')).toBeTruthy()
    expect(within(table).queryByText('Malaika')).toBeNull()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by species' }), '')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort animals' }), 'name')
    const rows = within(table).getAllByRole('row')
    expect(rows[1].textContent).toContain('Bibi')
  })

  it('validates registration and creates then edits a local demo animal', async () => {
    const user = userEvent.setup()
    renderLivestock('/dashboard-demo/livestock/new')

    expect(await screen.findByRole('heading', { name: 'Register livestock' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Register animal' }))
    expect(await screen.findByText('Choose a species.')).toBeTruthy()

    await user.selectOptions(screen.getByLabelText(/Species/), 'goat')
    await user.type(screen.getByLabelText('Name'), 'Tendaji')
    await user.type(screen.getByLabelText('Tag or identification code'), 'G-100')
    await user.click(screen.getByRole('button', { name: 'Register animal' }))

    expect(await screen.findByRole('heading', { name: 'Tendaji' })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Edit record' }))
    const nameField = await screen.findByLabelText('Name')
    await user.clear(nameField)
    await user.type(nameField, 'Tendaji Updated')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { name: 'Tendaji Updated' })).toBeTruthy()
  })

  it('shows read-only health and breeding history and records terminal death status', async () => {
    const user = userEvent.setup()
    renderLivestock('/dashboard-demo/livestock/demo-animal-malaika')

    expect(await screen.findByRole('heading', { name: 'Malaika' })).toBeTruthy()
    expect(await screen.findByText('Routine health check')).toBeTruthy()
    expect(screen.getByText('mating')).toBeTruthy()
    expect(screen.queryByLabelText('Status')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Record death' }))
    await user.type(screen.getByLabelText(/Description/), 'Natural causes')
    await user.click(screen.getByRole('button', { name: 'Confirm death record' }))

    expect(await screen.findByText('Death record saved. Animal status is now deceased.')).toBeTruthy()
    expect(screen.getByText('Deceased', { selector: '.animal-status' })).toBeTruthy()
    expect(await screen.findByText('Natural causes')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record death' })).toBeNull()
  })

  it('provides a clear empty state without presenting invented example records', async () => {
    window.history.pushState({}, '', '/dashboard-demo/livestock?scenario=empty-livestock')
    renderLivestock('/dashboard-demo/livestock?scenario=empty-livestock')

    expect(await screen.findByRole('heading', { name: 'No livestock registered yet' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Register your first animal' })).toBeTruthy()
  })
})
