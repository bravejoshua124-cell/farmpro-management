import { z } from 'zod'

export const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must contain at least 6 characters.'),
})

export type SignInValues = z.infer<typeof signInSchema>

export const registrationSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must contain at least 8 characters.'),
  confirmPassword: z.string(),
}).refine((values) => values.password === values.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords must match.',
})

export type RegistrationValues = z.infer<typeof registrationSchema>

export const recoverySchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
})

export type RecoveryValues = z.infer<typeof recoverySchema>

export const resetPasswordSchema = z.object({
  password: z.string().min(8, 'Password must contain at least 8 characters.'),
  confirmPassword: z.string(),
}).refine((values) => values.password === values.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords must match.',
})

export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>
