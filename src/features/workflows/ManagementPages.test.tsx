import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { emptyWorkflowData } from './workflowTypes'
import { SupplierFormPage } from './ManagementPages'

const { mockUseWorkflows } = vi.hoisted(() => ({
  mockUseWorkflows: vi.fn(),
}))

vi.mock('./WorkflowProvider', () => ({
  getWorkflowErrorMessage: () => 'Unable to save.',
  useWorkflows: () => mockUseWorkflows(),
}))

afterEach(() => {
  cleanup()
  mockUseWorkflows.mockReset()
})

describe('supplier form', () => {
  it('hydrates every field when an asynchronously loaded supplier is edited', async () => {
    const contact = {
      id: 'supplier-1',
      farmId: 'farm-1',
      role: 'both' as const,
      name: 'Kashari Feed Store',
      phone: '+256700000000',
      email: 'feed@example.test',
      address: 'Kashari',
    }
    const loadingState = {
      data: emptyWorkflowData,
      status: 'loading',
      error: null,
      demoMode: false,
      pathPrefix: '/purchases/suppliers',
      refresh: vi.fn(),
      saveCounterparty: vi.fn(),
    }
    mockUseWorkflows.mockReturnValue(loadingState)

    const view = render(
      <MemoryRouter initialEntries={['/purchases/suppliers/supplier-1/edit']}>
        <Routes>
          <Route
            path="/purchases/suppliers/:supplierId/edit"
            element={<SupplierFormPage />}
          />
        </Routes>
      </MemoryRouter>,
    )

    mockUseWorkflows.mockReturnValue({
      ...loadingState,
      data: { ...emptyWorkflowData, counterparties: [contact] },
      status: 'ready',
    })
    view.rerender(
      <MemoryRouter initialEntries={['/purchases/suppliers/supplier-1/edit']}>
        <Routes>
          <Route
            path="/purchases/suppliers/:supplierId/edit"
            element={<SupplierFormPage />}
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe(contact.name)
      expect((screen.getByLabelText('Contact role') as HTMLSelectElement).value).toBe('both')
      expect((screen.getByLabelText('Phone (optional)') as HTMLInputElement).value).toBe(contact.phone)
      expect((screen.getByLabelText('Email (optional)') as HTMLInputElement).value).toBe(contact.email)
      expect((screen.getByLabelText('Address (optional)') as HTMLTextAreaElement).value).toBe(contact.address)
    })
  })

  it('creates a customer using the customer-only role options', async () => {
    const user = userEvent.setup()
    const saveCounterparty = vi.fn().mockResolvedValue('customer-1')
    mockUseWorkflows.mockReturnValue({
      data: emptyWorkflowData,
      status: 'ready',
      error: null,
      demoMode: false,
      pathPrefix: '/sales/customers',
      refresh: vi.fn(),
      saveCounterparty,
    })
    render(
      <MemoryRouter initialEntries={['/sales/customers/new']}>
        <Routes>
          <Route path="/sales/customers/new" element={<SupplierFormPage contactType="customer" />} />
          <Route path="/sales/customers" element={<p>Customer register reached</p>} />
        </Routes>
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText('Name'), 'QA customer')
    expect((screen.getByLabelText('Contact role') as HTMLSelectElement).value).toBe('customer')
    await user.click(screen.getByRole('button', { name: 'Save customer' }))

    expect(await screen.findByText('Customer register reached')).toBeTruthy()
    expect(saveCounterparty).toHaveBeenCalledWith({
      role: 'customer',
      name: 'QA customer',
      phone: null,
      email: null,
      address: null,
    }, undefined)
  })
})
