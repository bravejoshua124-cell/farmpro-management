import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from './providers/AuthProvider'
import { ThemeProvider } from './providers/ThemeProvider'
import { AppRouter, getFarmOnboardingRedirect } from './router'
import { NotFoundPage } from '../features/modules/ModulePage'

afterEach(cleanup)

beforeEach(() => {
  window.history.pushState({}, '', '/')
})

describe('protected routing', () => {
  it('redirects an unauthenticated dashboard request to sign-in', async () => {
    window.history.pushState({}, '', '/dashboard')

    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/dashboard']}>
            <AppRouter />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>,
    )

    expect(await screen.findByRole('heading', { name: 'Sign in to FarmPro' })).toBeTruthy()
  })

  it('redirects an empty-farm account to onboarding', () => {
    expect(getFarmOnboardingRedirect('empty', '/dashboard')).toBe('/onboarding')
  })

  it('allows farm setup and redirects an existing farm away from onboarding', () => {
    expect(getFarmOnboardingRedirect('empty', '/onboarding')).toBeNull()
    expect(getFarmOnboardingRedirect('ready', '/onboarding')).toBe('/dashboard')
  })

  it('returns demo users to the demo dashboard from an unknown route', () => {
    render(
      <MemoryRouter>
        <NotFoundPage dashboardPath="/dashboard-demo" />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'Back to dashboard' }).getAttribute('href'))
      .toBe('/dashboard-demo')
  })
})
