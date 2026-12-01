import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../app/providers/AuthProvider'
import { ThemeProvider } from '../../app/providers/ThemeProvider'
import { DemoFarmProvider } from '../dashboard/demo/DemoFarmProvider'
import { DemoLivestockProvider } from '../livestock/demo/DemoLivestockProvider'
import { DemoPoultryProvider } from '../poultry/demo/DemoPoultryProvider'
import { InventoryRoutes } from './InventoryRoutes'
import { DemoInventoryProvider } from './demo/DemoInventoryProvider'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo/inventory')
})

function renderInventory(path = '/dashboard-demo/inventory') {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <DemoFarmProvider>
            <DemoLivestockProvider>
              <DemoPoultryProvider>
                <DemoInventoryProvider>
                  <Routes>
                    <Route
                      path="/dashboard-demo/inventory/*"
                      element={<InventoryRoutes demoMode pathPrefix="/dashboard-demo/inventory" />}
                    />
                  </Routes>
                </DemoInventoryProvider>
              </DemoPoultryProvider>
            </DemoLivestockProvider>
          </DemoFarmProvider>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  )
}

describe('inventory module', () => {
  it('shows derived balances and filters the item list', async () => {
    const user = userEvent.setup()
    renderInventory()

    expect(await screen.findByRole('heading', { name: 'Inventory' })).toBeTruthy()
    expect(within(screen.getByLabelText('Inventory summary')).getByText('4')).toBeTruthy()
    const table = screen.getByRole('table', { name: 'Inventory items and current stock balances' })
    expect(within(table).getByText('73 kg')).toBeTruthy()
    expect(within(table).getByText('Layer feed')).toBeTruthy()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by stock status' }), 'low')
    expect(within(table).getByText('Layer feed')).toBeTruthy()
    expect(within(table).queryByText('Egg trays')).toBeNull()
  })

  it('creates and edits an inventory item without changing existing stock history', async () => {
    const user = userEvent.setup()
    renderInventory('/dashboard-demo/inventory/new')

    await user.click(screen.getByRole('button', { name: 'Save item' }))
    expect(await screen.findByText('Enter an item name.')).toBeTruthy()
    await user.type(screen.getByLabelText(/Item name/), 'Browser test container')
    await user.selectOptions(screen.getByLabelText(/Category/), 'supplies')
    await user.selectOptions(screen.getByLabelText(/Base unit/), 'unit')
    await user.type(screen.getByLabelText('Minimum stock level'), '2')
    await user.click(screen.getByRole('button', { name: 'Save item' }))

    expect(await screen.findByRole('heading', { name: 'Browser test container' })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Edit item' }))
    const name = await screen.findByLabelText(/Item name/)
    await user.clear(name)
    await user.type(name, 'Water storage container')
    await user.click(screen.getByRole('button', { name: 'Save item' }))
    expect(await screen.findByRole('heading', { name: 'Water storage container' })).toBeTruthy()
  })

  it('locks category and unit changes after movement history exists', async () => {
    renderInventory('/dashboard-demo/inventory/demo-inventory-feed/edit')

    expect(await screen.findByRole('heading', { name: 'Edit inventory item' })).toBeTruthy()
    expect(screen.getByLabelText('Category').hasAttribute('readonly')).toBe(true)
    expect(screen.getByLabelText('Base unit').hasAttribute('readonly')).toBe(true)
    expect(screen.getAllByText(/Locked because transaction or health history references this item/)).toHaveLength(2)
  })

  it('records an adjustment, then appends its exact reversal without rewriting history', async () => {
    const user = userEvent.setup()
    renderInventory('/dashboard-demo/inventory/demo-inventory-feed/adjust')

    expect(await screen.findByRole('heading', { name: 'Adjust stock' })).toBeTruthy()
    await user.type(screen.getByLabelText(/Signed quantity change/), '-2')
    await user.type(screen.getByLabelText(/Reason/), 'Corrected after a second count')
    await user.click(screen.getByRole('button', { name: 'Review adjustment' }))
    const confirmation = await screen.findByRole('dialog', { name: 'Record this stock adjustment?' })
    await user.click(within(confirmation).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Review adjustment' }))
    const repeatedConfirmation = await screen.findByRole('dialog', { name: 'Record this stock adjustment?' })
    await user.click(within(repeatedConfirmation).getByRole('button', { name: 'Record movement' }))
    expect(await screen.findByRole('heading', { name: 'Layer feed' })).toBeTruthy()
    expect(within(screen.getByLabelText('Inventory item details')).getByText('71 kg')).toBeTruthy()

    const reverseLinks = await screen.findAllByRole('link', { name: 'Reverse this adjustment' })
    const newAdjustmentLink = reverseLinks.find((link) => link.getAttribute('href')?.includes('demo-inventory-adjustment-'))
    expect(newAdjustmentLink).toBeTruthy()
    if (!newAdjustmentLink) throw new Error('The newly recorded adjustment cannot be reversed.')
    await user.click(newAdjustmentLink)
    expect(await screen.findByRole('heading', { name: 'Reverse stock adjustment' })).toBeTruthy()
    const reversalAmount = screen.getByLabelText(/Signed quantity change/)
    expect(reversalAmount.getAttribute('readonly')).toBe('')
    expect(reversalAmount).toHaveProperty('value', '2')
    await user.click(screen.getByRole('button', { name: 'Review adjustment' }))
    const reversalConfirmation = await screen.findByRole('dialog', { name: 'Append this reversal adjustment?' })
    await user.click(within(reversalConfirmation).getByRole('button', { name: 'Record movement' }))

    expect(await screen.findByRole('heading', { name: 'Layer feed' })).toBeTruthy()
    expect(within(screen.getByLabelText('Inventory item details')).getByText('73 kg')).toBeTruthy()
    expect(await screen.findByText('Reverses an earlier adjustment')).toBeTruthy()
  })

  it('requires a linked source when selected and records non-medicine stock use', async () => {
    const user = userEvent.setup()
    renderInventory('/dashboard-demo/inventory/demo-inventory-feed/consume')

    expect(await screen.findByRole('heading', { name: 'Record stock use' })).toBeTruthy()
    await user.type(screen.getByLabelText(/Quantity used/), '1')
    await user.selectOptions(screen.getByLabelText('Linked source'), 'batch')
    await user.click(screen.getByRole('button', { name: 'Review stock use' }))
    expect(await screen.findByText('Choose a poultry batch for this linked stock use.')).toBeTruthy()

    const batch = screen.getByLabelText(/Poultry batch/)
    const batchId = (batch as HTMLSelectElement).options[1]?.value
    expect(batchId).toBeTruthy()
    if (!batchId) throw new Error('No poultry batch is available in the local preview.')
    await user.selectOptions(batch, batchId)
    await user.click(screen.getByRole('button', { name: 'Review stock use' }))
    const confirmation = await screen.findByRole('dialog', { name: 'Record this stock use?' })
    await user.click(within(confirmation).getByRole('button', { name: 'Record movement' }))

    expect(await screen.findByRole('heading', { name: 'Layer feed' })).toBeTruthy()
    expect(within(screen.getByLabelText('Inventory item details')).getByText('72 kg')).toBeTruthy()
  })

  it('keeps medicine consumption in the treatment workflow and shows an empty state', async () => {
    renderInventory('/dashboard-demo/inventory/demo-inventory-medicine/consume')
    expect(await screen.findByText(/Medicine use must be recorded with a treatment or vaccination/)).toBeTruthy()

    cleanup()
    window.history.pushState({}, '', '/dashboard-demo/inventory?scenario=empty-inventory')
    renderInventory('/dashboard-demo/inventory?scenario=empty-inventory')
    expect(await screen.findByRole('heading', { name: 'No inventory items yet' })).toBeTruthy()
  })
})
