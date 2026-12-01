import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getWorkflowErrorMessage, useWorkflows, WorkflowProvider } from './WorkflowProvider'

const mocks = vi.hoisted(() => ({
  getWorkflowData: vi.fn(),
  useAuth: vi.fn(),
  useDemoWorkflows: vi.fn(),
  useFarm: vi.fn(),
}))

vi.mock('../../app/providers/AuthProvider', () => ({ useAuth: mocks.useAuth }))
vi.mock('../../app/providers/FarmProvider', () => ({ useFarm: mocks.useFarm }))
vi.mock('./demo/DemoWorkflowsProvider', () => ({ useDemoWorkflows: mocks.useDemoWorkflows }))
vi.mock('./workflowApi', () => ({
  createBreedingEvent: vi.fn(),
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  getWorkflowData: mocks.getWorkflowData,
  recordExpense: vi.fn(),
  recordExpensePayment: vi.fn(),
  recordHealthEvent: vi.fn(),
  recordProduction: vi.fn(),
  saveCounterparty: vi.fn(),
  setTaskStatus: vi.fn(),
  updateTask: vi.fn(),
}))

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useAuth.mockReturnValue({ client: {} })
  mocks.useFarm.mockReturnValue({ farm: { id: 'qa-farm' } })
  mocks.useDemoWorkflows.mockReturnValue(null)
  mocks.getWorkflowData.mockRejectedValue(new Error('Simulated internal backend detail'))
})

function WorkflowStatus() {
  const { error, status } = useWorkflows()
  return (
    <>
      <span>{status}</span>
      {error && <div role="alert">{error}</div>}
    </>
  )
}

describe('workflow error handling', () => {
  it('does not expose backend details when workflow data fails to load', async () => {
    render(
      <WorkflowProvider section="production" pathPrefix="/production">
        <WorkflowStatus />
      </WorkflowProvider>,
    )

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Farm workflow data could not be loaded. Check your connection and try again.')
    expect(alert.textContent).not.toContain('Simulated internal backend detail')
  })

  it('maps known operation errors and hides unknown backend details', () => {
    expect(getWorkflowErrorMessage(new Error('permission denied for table'))).toBe(
      'FarmPro could not verify permission to update this record. Refresh and try again.',
    )
    expect(getWorkflowErrorMessage({ message: 'Simulated internal backend detail' })).toBe(
      'The operation could not be completed. Check the details and try again.',
    )
  })
})
