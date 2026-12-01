import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../app/providers/AuthProvider'
import { ThemeProvider } from '../../app/providers/ThemeProvider'
import { DemoFarmProvider } from '../dashboard/demo/DemoFarmProvider'
import { DemoInventoryProvider } from '../inventory/demo/DemoInventoryProvider'
import { InventoryRoutes } from '../inventory/InventoryRoutes'
import { DemoPurchasesProvider } from './demo/DemoPurchasesProvider'
import { PurchasesRoutes } from './PurchasesRoutes'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo/purchases')
})

function renderPurchases(path = '/dashboard-demo/purchases') {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <DemoFarmProvider>
            <DemoInventoryProvider>
              <DemoPurchasesProvider>
                <Link to="/dashboard-demo/inventory/demo-inventory-feed">Check feed stock</Link>
                <Routes>
                  <Route
                    path="/dashboard-demo/purchases/*"
                    element={<PurchasesRoutes demoMode pathPrefix="/dashboard-demo/purchases" />}
                  />
                  <Route
                    path="/dashboard-demo/inventory/*"
                    element={<InventoryRoutes demoMode pathPrefix="/dashboard-demo/inventory" />}
                  />
                </Routes>
              </DemoPurchasesProvider>
            </DemoInventoryProvider>
          </DemoFarmProvider>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  )
}

describe('purchases module', () => {
  it('shows calculated totals and filters by supplier, payment status, and search', async () => {
    const user = userEvent.setup()
    renderPurchases()

    expect(await screen.findByRole('heading', { name: 'Purchases' })).toBeTruthy()
    const table = screen.getByRole('table', { name: 'Purchases and their calculated payment balances' })
    expect(within(table).getByText('GR-041')).toBeTruthy()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by payment status' }), 'unpaid')
    expect(within(table).getByText('GR-044')).toBeTruthy()
    expect(within(table).queryByText('GR-041')).toBeNull()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by payment status' }), '')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by supplier' }), 'walk-in')
    expect(within(table).getByText('GR-044')).toBeTruthy()
    expect(within(table).queryByText('GR-041')).toBeNull()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by supplier' }), '')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort purchases' }), 'total-high')
    expect(within(table).getAllByRole('row')[1]?.textContent).toContain('GR-036')

    await user.type(screen.getByRole('searchbox', { name: 'Search purchases' }), 'not-a-purchase')
    expect(await screen.findByText('No purchases match those filters')).toBeTruthy()
  })

  it('posts a reviewed multi-line purchase and derives the new inventory balance', async () => {
    const user = userEvent.setup()
    renderPurchases()

    await user.click(screen.getByRole('link', { name: 'Record purchase' }))
    await user.selectOptions(screen.getByLabelText(/Supplier/), 'demo-supplier-kijani')
    await user.type(screen.getByLabelText('Reference (optional)'), 'GR-999')
    await user.selectOptions(screen.getByLabelText('Inventory item for line 1'), 'demo-inventory-feed')
    await user.clear(screen.getByLabelText('Quantity received'))
    await user.type(screen.getByLabelText('Quantity received'), '2.5')
    await user.clear(screen.getByLabelText('Unit cost (UGX)'))
    await user.type(screen.getByLabelText('Unit cost (UGX)'), '1000')
    await user.click(screen.getByRole('button', { name: 'Add line' }))
    await user.selectOptions(screen.getByLabelText('Inventory item for line 2'), 'demo-inventory-medicine')
    const quantities = screen.getAllByLabelText('Quantity received')
    await user.clear(quantities[1]!)
    await user.type(quantities[1]!, '1')
    const costs = screen.getAllByLabelText('Unit cost (UGX)')
    await user.clear(costs[1]!)
    await user.type(costs[1]!, '500')
    await user.click(screen.getByRole('button', { name: 'Review purchase' }))

    const dialog = await screen.findByRole('dialog', { name: 'Review purchase' })
    expect(within(dialog).getByText(/3,000/)).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and post' }))

    expect(await screen.findByRole('heading', { name: 'GR-999' })).toBeTruthy()
    expect(screen.getAllByText(/3,000/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('link', { name: 'Check feed stock' }))
    expect(await screen.findByRole('heading', { name: 'Layer feed' })).toBeTruthy()
    expect(within(screen.getByLabelText('Inventory item details')).getByText('75.5 kg')).toBeTruthy()
  })

  it('validates purchase quantities and supports a walk-in supplier', async () => {
    const user = userEvent.setup()
    renderPurchases('/dashboard-demo/purchases/new')

    await user.selectOptions(screen.getByLabelText('Inventory item for line 1'), 'demo-inventory-feed')
    await user.clear(screen.getByLabelText('Quantity received'))
    await user.type(screen.getByLabelText('Quantity received'), '0')
    await user.click(screen.getByRole('button', { name: 'Review purchase' }))
    expect(await screen.findByText('Enter a positive quantity with up to three decimal places.')).toBeTruthy()

    await user.clear(screen.getByLabelText('Quantity received'))
    await user.type(screen.getByLabelText('Quantity received'), '1')
    await user.click(screen.getByRole('button', { name: 'Review purchase' }))
    const dialog = await screen.findByRole('dialog', { name: 'Review purchase' })
    expect(within(dialog).getByText('Walk-in / unregistered supplier')).toBeTruthy()
  })

  it('rejects payments above the current balance and records a confirmed partial payment', async () => {
    const user = userEvent.setup()
    renderPurchases('/dashboard-demo/purchases/demo-purchase-gr-041/payments/new')

    expect(await screen.findByRole('heading', { name: 'Record supplier payment' })).toBeTruthy()
    const amount = screen.getByLabelText('Amount (UGX)')
    await user.type(amount, '999999')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    expect(await screen.findByText('Enter a positive amount no greater than the current outstanding balance.')).toBeTruthy()

    await user.clear(amount)
    await user.type(amount, '1000')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    const dialog = await screen.findByRole('dialog', { name: 'Review payment' })
    await user.click(within(dialog).getByRole('button', { name: 'Confirm payment' }))

    expect(await screen.findByRole('heading', { name: 'GR-041' })).toBeTruthy()
    expect(screen.getAllByText(/89,000/).length).toBeGreaterThan(0)
    expect(screen.getByText('2 recorded payments')).toBeTruthy()
  })

  it('shows the purchase empty state for an explicit demo scenario', async () => {
    window.history.pushState({}, '', '/dashboard-demo/purchases?scenario=empty-purchases')
    renderPurchases('/dashboard-demo/purchases?scenario=empty-purchases')

    expect(await screen.findByRole('heading', { name: 'No purchases recorded yet' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Record your first purchase' })).toBeTruthy()
  })
})
