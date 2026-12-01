import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, SupabaseClient, User } from '@supabase/supabase-js'
import { supabaseClient, supabaseConfigurationMessage } from '../../lib/supabase/client'

type AuthStatus = 'loading' | 'unconfigured' | 'anonymous' | 'authenticated'

interface AuthContextValue {
  client: SupabaseClient | null
  status: AuthStatus
  session: Session | null
  user: User | null
  error: string | null
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<{ requiresEmailConfirmation: boolean }>
  resetPassword: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>(
    supabaseClient ? 'loading' : 'unconfigured',
  )
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabaseClient) {
      setStatus('unconfigured')
      return
    }

    let active = true
    const { data } = supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setStatus(nextSession ? 'authenticated' : 'anonymous')
      setError(null)
    })

    void supabaseClient.auth.getSession().then(({ data: sessionData, error: sessionError }) => {
      if (!active) return
      if (sessionError) {
        setError(sessionError.message)
        setSession(null)
        setStatus('anonymous')
        return
      }
      setSession(sessionData.session)
      setStatus(sessionData.session ? 'authenticated' : 'anonymous')
    }).catch((cause: unknown) => {
      if (!active) return
      setError(cause instanceof Error ? cause.message : 'Session restoration failed.')
      setSession(null)
      setStatus('anonymous')
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabaseClient) throw new Error(supabaseConfigurationMessage)
    setError(null)
    const { error: signInError } = await supabaseClient.auth.signInWithPassword({
      email,
      password,
    })
    if (signInError) throw signInError
  }, [])

  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabaseClient) throw new Error(supabaseConfigurationMessage)
    setError(null)
    const { data, error: signUpError } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/sign-in?confirmed=1`,
      },
    })
    if (signUpError) throw signUpError
    return { requiresEmailConfirmation: !data.session }
  }, [])

  const resetPassword = useCallback(async (email: string) => {
    if (!supabaseClient) throw new Error(supabaseConfigurationMessage)
    setError(null)
    const { error: resetError } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (resetError) throw resetError
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    if (!supabaseClient) throw new Error(supabaseConfigurationMessage)
    setError(null)
    const { error: updateError } = await supabaseClient.auth.updateUser({ password })
    if (updateError) throw updateError
  }, [])

  const signOut = useCallback(async () => {
    if (!supabaseClient) return
    const { error: signOutError } = await supabaseClient.auth.signOut()
    if (signOutError) throw signOutError
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      client: supabaseClient,
      status,
      session,
      user: session?.user ?? null,
      error,
      signIn,
      signUp,
      resetPassword,
      updatePassword,
      signOut,
    }),
    [status, session, error, signIn, signUp, resetPassword, updatePassword, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
