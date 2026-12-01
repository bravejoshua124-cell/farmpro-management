import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Mail } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { AuthLayout } from './AuthLayout'
import { recoverySchema, type RecoveryValues } from './signInSchema'

export function ForgotPasswordPage() {
  const { resetPassword, status } = useAuth()
  const [formError, setFormError] = useState<string | null>(null)
  const [emailSent, setEmailSent] = useState(false)
  const form = useForm<RecoveryValues>({
    resolver: zodResolver(recoverySchema),
    defaultValues: { email: '' },
  })

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setFormError(null)
    setEmailSent(false)
    try {
      await resetPassword(email)
      setEmailSent(true)
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'The reset email could not be sent. Try again.')
    }
  })

  return (
    <AuthLayout
      eyebrow="Account recovery"
      title="Reset your password"
      description="Enter your account email to receive a secure reset link."
    >
      {status === 'unconfigured' && (
        <div className="notice notice-info" role="status">
          <span className="notice-title">Supabase is not configured</span>
          <span>Add the local environment values from <code>.env.example</code> to enable password recovery.</span>
        </div>
      )}
      {emailSent && (
        <div className="notice notice-info" role="status">
          <span className="notice-title">Reset link sent</span>
          <span>Check your email and open the link to choose a new password.</span>
        </div>
      )}
      <form className="sign-in-form" onSubmit={onSubmit} noValidate>
        <label className="field-label" htmlFor="recovery-email">Email address</label>
        <div className={`input-wrap ${form.formState.errors.email ? 'input-wrap-error' : ''}`}>
          <Mail size={18} aria-hidden="true" />
          <input id="recovery-email" type="email" autoComplete="email" placeholder="you@example.com"
            aria-invalid={Boolean(form.formState.errors.email)}
            aria-describedby={form.formState.errors.email ? 'recovery-email-error' : undefined}
            disabled={status === 'unconfigured' || form.formState.isSubmitting}
            {...form.register('email')} />
        </div>
        {form.formState.errors.email && <p className="field-error" id="recovery-email-error">{form.formState.errors.email.message}</p>}
        {formError && <div className="notice notice-error" role="alert">{formError}</div>}
        <button className="button button-primary sign-in-submit" type="submit"
          disabled={status === 'unconfigured' || form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Sending link…' : 'Send reset link'}
          {!form.formState.isSubmitting && <ArrowRight size={18} />}
        </button>
      </form>
      <div className="auth-links auth-links-centered"><Link to="/sign-in">Back to sign in</Link></div>
    </AuthLayout>
  )
}
