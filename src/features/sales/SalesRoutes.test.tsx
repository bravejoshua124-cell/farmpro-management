import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../app/providers/AuthProvider'
import { ThemeProvider } from '../../app/providers/ThemeProvider'
import { DemoFarmProvider } from '../dashboard/demo/DemoFarmProvider'
import { DemoInventoryProvider } from '../inventory/demo/DemoInventoryProvider'
import { InventoryRoutes } from '../inventory/InventoryRoutes'
import { DemoLivestockProvider } from '../livestock/demo/DemoLivestockProvider'
import { DemoPoultryProvider } from '../poultry/demo/DemoPoultryProvider'
import { DemoSalesProvider } from './demo/DemoSalesProvider'
import { DemoPurchasesProvider } from '../purchases/demo/DemoPurchasesProvider'
import { DemoWorkflowsProvider } from '../workflows/demo/DemoWorkflowsProvider'
import { SalesRoutes } from './SalesRoutes'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo/sales')
})

function renderSales(path = '/dashboard-demo/sales') {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <DemoFarmProvider>
            <DemoLivestockProvider>
              <DemoPoultryProvider>
                <DemoInventoryProvider>
                  <DemoPurchasesProvider>
                    <DemoSalesProvider>
                      <DemoWorkflowsProvider>
                        <Link to="/dashboard-demo/inventory/demo-inventory-product">Check product stock</Link>
                        <Routes>
                          <Route
                            path="/dashboard-demo/sales/*"
                            element={<SalesRoutes demoMode pathPrefix="/dashboard-demo/sales" />}
                          />
                          <Route
                            path="/dashboard-demo/inventory/*"
                            element={<InventoryRoutes demoMode pathPrefix="/dashboard-demo/inventory" />}
                          />
                        </Routes>
                      </DemoWorkflowsProvider>
                    </DemoSalesProvider>
                  </DemoPurchasesProvider>
                </DemoInventoryProvider>
              </DemoPoultryProvider>
            </DemoLivestockProvider>
          </DemoFarmProvider>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  )
}

describe('sales module', () => {
  it('shows calculated sale totals and filters by payment status and search', async () => {
    const user = userEvent.setup()
    renderSales()

    expect(await screen.findByRole('heading', { name: 'Sales' })).toBeTruthy()
    const table = screen.getByRole('table', { name: 'Sales documents and their calculated payment balances' })
    expect(within(table).getByText('SP-027')).toBeTruthy()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by payment status' }), 'unpaid')
    expect(within(table).getByText('SP-027')).toBeTruthy()
    expect(within(table).queryByText('SP-024')).toBeNull()
    await user.type(screen.getByRole('searchbox', { name: 'Search sales' }), 'not-a-sale')
    expect(await screen.findByText('No sales match those filters')).toBeTruthy()
  })

  it('posts a reviewed demo sale once and derives the new product stock balance', async () => {
    const user = userEvent.setup()
    renderSales()

    await user.click(screen.getByRole('link', { name: 'Record sale' }))
    await user.selectOptions(screen.getByLabelText('Source'), 'demo-inventory-product')
    await user.type(screen.getByLabelText('Reference (optional)'), 'SP-999')
    await user.clear(screen.getByLabelText('Unit price (UGX)'))
    await user.type(screen.getByLabelText('Unit price (UGX)'), '5000')
    await user.click(screen.getByRole('button', { name: 'Review sale' }))

    const dialog = await screen.findByRole('dialog', { name: 'Review sale' })
    expect(within(dialog).getByText(/5,000/)).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and post' }))

    expect(await screen.findByRole('heading', { name: 'SP-999' })).toBeTruthy()
    expect(screen.getAllByText(/5,000/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('link', { name: 'Check product stock' }))
    expect(await screen.findByRole('heading', { name: 'Egg trays' })).toBeTruthy()
    expect(within(screen.getByLabelText('Inventory item details')).getByText('11 tray')).toBeTruthy()
  })

  it('rejects a payment above the current balance and records a confirmed partial payment', async () => {
    const user = userEvent.setup()
    renderSales('/dashboard-demo/sales/demo-sale-egg-trays')

    expect(await screen.findByRole('heading', { name: 'SP-031' })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Record payment' }))
    const amount = await screen.findByLabelText('Amount (UGX)')
    await user.type(amount, '70000')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    expect(await screen.findByText('Enter a positive amount no greater than the current outstanding balance.')).toBeTruthy()

    await user.clear(amount)
    await user.type(amount, '20000')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    const dialog = await screen.findByRole('dialog', { name: 'Review payment' })
    await user.click(within(dialog).getByRole('button', { name: 'Confirm payment' }))

    expect(await screen.findByRole('heading', { name: 'SP-031' })).toBeTruthy()
    expect((await screen.findAllByText(/60,000/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/40,000/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/20,000/).length).toBeGreaterThan(0)
  })

  it('renders the empty sales state for an explicit demo scenario', async () => {
    window.history.pushState({}, '', '/dashboard-demo/sales?scenario=empty-sales')
    renderSales('/dashboard-demo/sales?scenario=empty-sales')

    expect(await screen.findByRole('heading', { name: 'No sales recorded yet' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Record your first sale' })).toBeTruthy()
  })

  it('creates a customer from Sales and exposes it to the sale form', async () => {
    const user = userEvent.setup()
    renderSales()

    await user.click(await screen.findByRole('link', { name: 'Manage customers' }))
    expect(await screen.findByRole('heading', { name: 'Customers' })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Add customer' }))
    await user.type(await screen.findByLabelText('Name'), 'QA customer')
    await user.click(screen.getByRole('button', { name: 'Save customer' }))

    expect(await screen.findByText('QA customer')).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Go to sales' }))
    await user.click(await screen.findByRole('link', { name: 'Record sale' }))
    const customer = await screen.findByLabelText('Customer')
    const customerOption = within(customer).getByRole('option', { name: 'QA customer' })
    await user.selectOptions(customer, (customerOption as HTMLOptionElement).value)

    expect((customer as HTMLSelectElement).value).toBe((customerOption as HTMLOptionElement).value)
  })
})
