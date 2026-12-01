import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../../app/providers/AuthProvider'
import { useFarm } from '../../../app/providers/FarmProvider'
import { ThemeProvider } from '../../../app/providers/ThemeProvider'
import { FarmManagementPage } from '../../farms/FarmManagementPage'
import { DemoFarmProvider, useDemoFarmManagement } from './DemoFarmProvider'
import { getDemoDashboardData } from './dashboardDemoData'
import { demoFarmId } from '../../farms/demo/farmDemoData'
import { DashboardDemoPage } from '../DashboardDemoPage'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo')
})

function DemoFarmConsumer() {
  const { farm } = useFarm()
  const operations = useDemoFarmManagement()

  return (
    <div>
      <span>{farm?.name ?? 'No farm'}</span>
      <button
        type="button"
        onClick={() => operations?.updateFarm({
          name: 'Updated Farm',
          currencyCode: 'UGX',
          timezone: 'Africa/Kampala',
        })}
      >
        Update
      </button>
    </div>
  )
}

describe('single-farm demo state', () => {
  it('loads one fictional farm and updates it in memory', () => {
    render(
      <DemoFarmProvider>
        <DemoFarmConsumer />
      </DemoFarmProvider>,
    )

    expect(screen.getByText('Kijani Demo Farm')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))
    expect(screen.getByText('Updated Farm')).toBeTruthy()
  })

  it('supports an explicit no-farm demo scenario', () => {
    window.history.pushState({}, '', '/dashboard-demo?scenario=no-farm')

    render(
      <DemoFarmProvider>
        <DemoFarmConsumer />
      </DemoFarmProvider>,
    )

    expect(screen.getByText('No farm')).toBeTruthy()
  })

  it('separates demo data from real farm IDs', () => {
    expect(getDemoDashboardData(demoFarmId, null, null, null, null, null, null)).toBeNull()
    expect(getDemoDashboardData('real-farm-id', null, null, null, null, null, null)).toBeNull()
  })

  it('renders the demo dashboard with a clear data banner', () => {
    render(
      <MemoryRouter>
        <DemoFarmProvider>
          <DashboardDemoPage />
        </DemoFarmProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Development demo data')).toBeTruthy()
    expect(screen.getByText(/Good (morning|afternoon|evening), Kijani Demo Farm/)).toBeTruthy()
  })

  it('creates the first farm, opens the dashboard, and keeps one farm editable', async () => {
    window.history.pushState({}, '', '/dashboard-demo/onboarding?scenario=no-farm')
    const user = userEvent.setup()

    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/dashboard-demo/onboarding']}>
            <DemoFarmProvider>
              <Routes>
                <Route path="/dashboard-demo/onboarding" element={<FarmManagementPage onboarding />} />
                <Route
                  path="/dashboard-demo"
                  element={<><p>Dashboard reached</p><Link to="/dashboard-demo/farms">Farm management</Link></>}
                />
                <Route path="/dashboard-demo/farms" element={<FarmManagementPage />} />
              </Routes>
            </DemoFarmProvider>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>,
    )

    await user.type(screen.getByLabelText(/Farm name/), 'Boundary Farm')
    await user.selectOptions(screen.getByLabelText(/Currency/), 'UGX')
    await user.click(screen.getByRole('button', { name: 'Create farm' }))

    expect(await screen.findByText('Dashboard reached')).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Farm management' }))

    expect(await screen.findByRole('heading', { name: 'Boundary Farm' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit farm details' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Create farm' })).toBeNull()
  })
})
