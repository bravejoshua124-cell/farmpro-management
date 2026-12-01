import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ThemeProvider, useTheme } from './ThemeProvider'

afterEach(cleanup)

beforeEach(() => {
  window.localStorage.clear()
  delete document.documentElement.dataset.theme
})

function ThemeConsumer() {
  const { theme, toggleTheme } = useTheme()
  return (
    <button type="button" onClick={toggleTheme}>
      {theme}
    </button>
  )
}

describe('theme behaviour', () => {
  it('starts in light mode and persists a dark-mode change', () => {
    render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'light' }))

    expect(screen.getByRole('button', { name: 'dark' })).toBeTruthy()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem('farmpro:theme')).toBe('dark')
  })
})
