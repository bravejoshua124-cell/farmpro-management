import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, LockKeyhole, Mail } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { signInSchema, type SignInValues } from './signInSchema'
import { AuthLayout } from './AuthLayout'

export function SignInPage() {
  const { signIn, status, error: sessionError } = useAuth()
  const [formError, setFormError] = useState<string | null>(null)
  const [searchParams] = useSearchParams()
  const confirmed = searchParams.get('confirmed') === '1'
  const passwordReset = searchParams.get('password-reset') === '1'
  const isConfigured = status !== 'unconfigured'
  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setFormError(null)
    try {
      await signIn(email, password)
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Sign-in failed. Try again.')
    }
  })

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Sign in to FarmPro"
      description="Use your account email and password to continue."
    >
      {confirmed && (
        <div className="notice notice-info" role="status">
          <span className="notice-title">Email confirmed</span>
          <span>Your account is ready. Sign in to continue.</span>
        </div>
      )}
      {passwordReset && (
        <div className="notice notice-info" role="status">
          <span className="notice-title">Password updated</span>
          <span>Sign in with your new password.</span>
        </div>
      )}
          {status === 'unconfigured' && (
            <div className="notice notice-info" role="status">
              <span className="notice-title">Supabase is not configured</span>
              <span>Add the local environment values from <code>.env.example</code> to enable sign-in.</span>
            </div>
          )}

          {sessionError && <div className="notice notice-error" role="alert">{sessionError}</div>}

          <form className="sign-in-form" onSubmit={onSubmit} noValidate>
            <label className="field-label" htmlFor="email">Email address</label>
            <div className={`input-wrap ${form.formState.errors.email ? 'input-wrap-error' : ''}`}>
              <Mail size={18} aria-hidden="true" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                aria-invalid={Boolean(form.formState.errors.email)}
                aria-describedby={form.formState.errors.email ? 'email-error' : undefined}
                disabled={!isConfigured || form.formState.isSubmitting}
                {...form.register('email')}
              />
            </div>
            {form.formState.errors.email && (
              <p className="field-error" id="email-error">{form.formState.errors.email.message}</p>
            )}

            <label className="field-label field-label-spaced" htmlFor="password">Password</label>
            <div className={`input-wrap ${form.formState.errors.password ? 'input-wrap-error' : ''}`}>
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                aria-invalid={Boolean(form.formState.errors.password)}
                aria-describedby={form.formState.errors.password ? 'password-error' : undefined}
                disabled={!isConfigured || form.formState.isSubmitting}
                {...form.register('password')}
              />
            </div>
            {form.formState.errors.password && (
              <p className="field-error" id="password-error">{form.formState.errors.password.message}</p>
            )}

            {formError && <div className="notice notice-error" role="alert">{formError}</div>}

            <button
              className="button button-primary sign-in-submit"
              type="submit"
              disabled={!isConfigured || form.formState.isSubmitting}
            >
              {form.formState.isSubmitting ? 'Signing in…' : 'Sign in'}
              {!form.formState.isSubmitting && <ArrowRight size={18} />}
            </button>
          </form>
      <div className="auth-links">
        <Link to="/forgot-password">Forgot password?</Link>
        <span>New to FarmPro? <Link to="/register">Create an account</Link></span>
      </div>
      <p className="auth-footnote">Farm management, made a little simpler.</p>
    </AuthLayout>
  )
}
