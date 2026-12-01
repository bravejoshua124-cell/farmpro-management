import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { AuthLayout } from './AuthLayout'
import { resetPasswordSchema, type ResetPasswordValues } from './signInSchema'

export function ResetPasswordPage() {
  const { status, updatePassword, signOut } = useAuth()
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const [passwordUpdated, setPasswordUpdated] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setFormError(null)
    try {
      await updatePassword(password)
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'The password could not be updated. Try again.')
      return
    }

    setPasswordUpdated(true)
    try {
      await signOut()
    } catch (cause) {
      setSignOutError(cause instanceof Error ? cause.message : 'The reset session could not be ended.')
      return
    }

    navigate('/sign-in?password-reset=1', { replace: true })
  })

  if (status === 'loading') {
    return (
      <AuthLayout eyebrow="Account recovery" title="Checking reset link" description="Please wait while your reset session is restored.">
        <div className="spinner" aria-label="Checking reset link" />
      </AuthLayout>
    )
  }

  if (status !== 'authenticated') {
    return (
      <AuthLayout eyebrow="Account recovery" title="Reset link unavailable" description="The link may be incomplete or expired.">
        <div className="notice notice-error" role="alert">
          <span>Request a new reset link before choosing a password.</span>
        </div>
        <div className="auth-links auth-links-centered"><Link to="/forgot-password">Request a new reset link</Link></div>
      </AuthLayout>
    )
  }

  if (passwordUpdated) {
    return (
      <AuthLayout eyebrow="Account recovery" title="Password updated" description="Your new password is ready to use.">
        <div className="notice notice-info" role="status">
          <span className="notice-title">Password changed</span>
          <span>Sign in with your new password to continue.</span>
        </div>
        {signOutError && (
          <div className="notice notice-error" role="alert">
            <span>We could not end the reset session: {signOutError} Continue to your account and sign out from the account menu.</span>
          </div>
        )}
        <div className="auth-links auth-links-centered">
          <Link to={signOutError ? '/dashboard' : '/sign-in'}>
            {signOutError ? 'Continue to your account' : 'Back to sign in'}
          </Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout eyebrow="Account recovery" title="Choose a new password" description="Use at least 8 characters.">
      <form className="sign-in-form" onSubmit={onSubmit} noValidate>
        <label className="field-label" htmlFor="reset-password">New password</label>
        <div className={`input-wrap ${form.formState.errors.password ? 'input-wrap-error' : ''}`}>
          <LockKeyhole size={18} aria-hidden="true" />
          <input id="reset-password" type="password" autoComplete="new-password" placeholder="At least 8 characters"
            aria-invalid={Boolean(form.formState.errors.password)}
            aria-describedby={form.formState.errors.password ? 'reset-password-error' : undefined}
            disabled={form.formState.isSubmitting}
            {...form.register('password')} />
        </div>
        {form.formState.errors.password && <p className="field-error" id="reset-password-error">{form.formState.errors.password.message}</p>}

        <label className="field-label field-label-spaced" htmlFor="reset-confirm-password">Confirm password</label>
        <div className={`input-wrap ${form.formState.errors.confirmPassword ? 'input-wrap-error' : ''}`}>
          <LockKeyhole size={18} aria-hidden="true" />
          <input id="reset-confirm-password" type="password" autoComplete="new-password" placeholder="Enter the password again"
            aria-invalid={Boolean(form.formState.errors.confirmPassword)}
            aria-describedby={form.formState.errors.confirmPassword ? 'reset-confirm-error' : undefined}
            disabled={form.formState.isSubmitting}
            {...form.register('confirmPassword')} />
        </div>
        {form.formState.errors.confirmPassword && <p className="field-error" id="reset-confirm-error">{form.formState.errors.confirmPassword.message}</p>}
        {formError && <div className="notice notice-error" role="alert">{formError}</div>}
        <button className="button button-primary sign-in-submit" type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Updating password…' : 'Update password'}
          {!form.formState.isSubmitting && <ArrowRight size={18} />}
        </button>
      </form>
    </AuthLayout>
  )
}
