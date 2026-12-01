import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, LockKeyhole, Mail } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { AuthLayout } from './AuthLayout'
import { registrationSchema, type RegistrationValues } from './signInSchema'

export function RegisterPage() {
  const { signUp, status } = useAuth()
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmationSent, setConfirmationSent] = useState(false)
  const form = useForm<RegistrationValues>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  })

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setFormError(null)
    setConfirmationSent(false)
    try {
      const result = await signUp(email, password)
      setConfirmationSent(result.requiresEmailConfirmation)
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Account registration failed. Try again.')
    }
  })

  return (
    <AuthLayout
      eyebrow="Create your workspace"
      title="Create a FarmPro account"
      description="Use an email and password you can access."
    >
      {status === 'unconfigured' && (
        <div className="notice notice-info" role="status">
          <span className="notice-title">Supabase is not configured</span>
          <span>Add the local environment values from <code>.env.example</code> to enable registration.</span>
        </div>
      )}
      {confirmationSent && (
        <div className="notice notice-info" role="status">
          <span className="notice-title">Check your email</span>
          <span>Confirm your email address, then sign in to continue to farm setup.</span>
        </div>
      )}
      <form className="sign-in-form" onSubmit={onSubmit} noValidate>
        <label className="field-label" htmlFor="register-email">Email address</label>
        <div className={`input-wrap ${form.formState.errors.email ? 'input-wrap-error' : ''}`}>
          <Mail size={18} aria-hidden="true" />
          <input id="register-email" type="email" autoComplete="email" placeholder="you@example.com"
            aria-invalid={Boolean(form.formState.errors.email)}
            aria-describedby={form.formState.errors.email ? 'register-email-error' : undefined}
            disabled={status === 'unconfigured' || form.formState.isSubmitting}
            {...form.register('email')} />
        </div>
        {form.formState.errors.email && <p className="field-error" id="register-email-error">{form.formState.errors.email.message}</p>}

        <label className="field-label field-label-spaced" htmlFor="register-password">Password</label>
        <div className={`input-wrap ${form.formState.errors.password ? 'input-wrap-error' : ''}`}>
          <LockKeyhole size={18} aria-hidden="true" />
          <input id="register-password" type="password" autoComplete="new-password" placeholder="At least 8 characters"
            aria-invalid={Boolean(form.formState.errors.password)}
            aria-describedby={form.formState.errors.password ? 'register-password-error' : undefined}
            disabled={status === 'unconfigured' || form.formState.isSubmitting}
            {...form.register('password')} />
        </div>
        {form.formState.errors.password && <p className="field-error" id="register-password-error">{form.formState.errors.password.message}</p>}

        <label className="field-label field-label-spaced" htmlFor="register-confirm-password">Confirm password</label>
        <div className={`input-wrap ${form.formState.errors.confirmPassword ? 'input-wrap-error' : ''}`}>
          <LockKeyhole size={18} aria-hidden="true" />
          <input id="register-confirm-password" type="password" autoComplete="new-password" placeholder="Enter the password again"
            aria-invalid={Boolean(form.formState.errors.confirmPassword)}
            aria-describedby={form.formState.errors.confirmPassword ? 'register-confirm-error' : undefined}
            disabled={status === 'unconfigured' || form.formState.isSubmitting}
            {...form.register('confirmPassword')} />
        </div>
        {form.formState.errors.confirmPassword && <p className="field-error" id="register-confirm-error">{form.formState.errors.confirmPassword.message}</p>}
        {formError && <div className="notice notice-error" role="alert">{formError}</div>}
        <button className="button button-primary sign-in-submit" type="submit"
          disabled={status === 'unconfigured' || form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Creating account…' : 'Create account'}
          {!form.formState.isSubmitting && <ArrowRight size={18} />}
        </button>
      </form>
      <div className="auth-links auth-links-centered"><span>Already have an account? <Link to="/sign-in">Sign in</Link></span></div>
    </AuthLayout>
  )
}
