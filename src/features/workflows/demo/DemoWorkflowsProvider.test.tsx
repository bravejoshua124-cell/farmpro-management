import { act, cleanup, renderHook } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DemoFarmProvider } from '../../dashboard/demo/DemoFarmProvider'
import { DemoInventoryProvider } from '../../inventory/demo/DemoInventoryProvider'
import { DemoLivestockProvider } from '../../livestock/demo/DemoLivestockProvider'
import { DemoPoultryProvider } from '../../poultry/demo/DemoPoultryProvider'
import { DemoPurchasesProvider, useDemoPurchases } from '../../purchases/demo/DemoPurchasesProvider'
import { DemoSalesProvider, useDemoSales } from '../../sales/demo/DemoSalesProvider'
import { DemoWorkflowsProvider, useDemoWorkflows } from './DemoWorkflowsProvider'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/dashboard-demo')
})

function DemoWorkflowProviders({ children }: PropsWithChildren) {
  return (
    <DemoFarmProvider>
      <DemoLivestockProvider>
        <DemoPoultryProvider>
          <DemoInventoryProvider>
            <DemoPurchasesProvider>
              <DemoSalesProvider>
                <DemoWorkflowsProvider>{children}</DemoWorkflowsProvider>
              </DemoSalesProvider>
            </DemoPurchasesProvider>
          </DemoInventoryProvider>
        </DemoPoultryProvider>
      </DemoLivestockProvider>
    </DemoFarmProvider>
  )
}

describe('demo workflow operations', () => {
  it('records a breeding event with optional fields omitted', async () => {
    const { result } = renderHook(() => useDemoWorkflows(), { wrapper: DemoWorkflowProviders })
    expect(result.current).not.toBeNull()
    let eventId = ''

    await act(async () => {
      eventId = await result.current!.saveBreedingEvent({
        damId: 'demo-animal-malaika',
        sireId: null,
        eventType: 'mating',
        eventDate: '2026-11-27',
        result: '',
        expectedDueDate: null,
        notes: null,
      })
    })

    expect(eventId).toContain('demo-breeding-')
    expect(result.current?.data.breeding[0]).toMatchObject({
      id: eventId,
      damLabel: 'Malaika',
      sireLabel: null,
      result: null,
      expectedDueDate: null,
      notes: null,
    })
  })

  it('saves nullable supplier contacts into purchase options', async () => {
    const { result } = renderHook(() => ({
      workflows: useDemoWorkflows(),
      purchases: useDemoPurchases(),
    }), { wrapper: DemoWorkflowProviders })
    let supplierId = ''

    await act(async () => {
      supplierId = await result.current.workflows!.saveCounterparty({
        role: 'supplier',
        name: 'Test supplier',
        phone: null,
        email: null,
        address: null,
      })
    })

    expect(result.current.purchases?.options.suppliers).toContainEqual({
      id: supplierId,
      name: 'Test supplier',
    })
  })

  it('saves customer contacts into sales options and removes them when the role changes', async () => {
    const { result } = renderHook(() => ({
      workflows: useDemoWorkflows(),
      sales: useDemoSales(),
    }), { wrapper: DemoWorkflowProviders })
    let customerId = ''

    await act(async () => {
      customerId = await result.current.workflows!.saveCounterparty({
        role: 'customer',
        name: 'QA customer',
        phone: null,
        email: null,
        address: null,
      })
    })

    expect(result.current.sales?.options.customers).toContainEqual({
      id: customerId,
      name: 'QA customer',
    })

    await act(async () => {
      await result.current.workflows!.saveCounterparty({
        role: 'supplier',
        name: 'QA customer',
        phone: null,
        email: null,
        address: null,
      }, customerId)
    })

    expect(result.current.sales?.options.customers).not.toContainEqual({
      id: customerId,
      name: 'QA customer',
    })
  })

  it('records expense payments with a nullable reference and updates the balance', async () => {
    const { result } = renderHook(() => useDemoWorkflows(), { wrapper: DemoWorkflowProviders })
    let expenseId = ''

    await act(async () => {
      expenseId = await result.current!.saveExpense({
        supplierId: null,
        category: 'maintenance',
        amount: '10000',
        spentOn: '2026-11-27',
        description: 'Test maintenance',
      }, 'expense-request')
    })
    await act(async () => {
      await result.current!.recordExpensePayment(expenseId, {
        amount: '4000',
        paidOn: '2026-11-28',
        method: 'cash',
        reference: null,
      }, 'payment-request')
    })

    expect(result.current?.data.expenses[0]).toMatchObject({
      id: expenseId,
      paidAmount: '4000',
      balanceAmount: '6000',
    })
    expect(result.current?.data.expensePayments[0]).toMatchObject({
      expenseId,
      amount: '4000',
      reference: null,
    })
  })
})
