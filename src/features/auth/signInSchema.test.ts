import { describe, expect, it } from 'vitest'
import {
  recoverySchema,
  registrationSchema,
  resetPasswordSchema,
  signInSchema,
} from './signInSchema'

describe('authentication form validation', () => {
  it('validates sign-in values', () => {
    expect(signInSchema.safeParse({ email: ' user@example.com ', password: 'secret1' }).success).toBe(true)
  })

  it('requires matching registration passwords with at least 8 characters', () => {
    expect(registrationSchema.safeParse({
      email: 'user@example.com',
      password: 'password1',
      confirmPassword: 'password1',
    }).success).toBe(true)

    expect(registrationSchema.safeParse({
      email: 'user@example.com',
      password: 'short',
      confirmPassword: 'short',
    }).success).toBe(false)

    expect(registrationSchema.safeParse({
      email: 'user@example.com',
      password: 'password1',
      confirmPassword: 'different1',
    }).success).toBe(false)
  })

  it('validates recovery and password-reset emails and passwords', () => {
    expect(recoverySchema.safeParse({ email: 'user@example.com' }).success).toBe(true)
    expect(resetPasswordSchema.safeParse({
      password: 'password1',
      confirmPassword: 'password1',
    }).success).toBe(true)
  })
})
