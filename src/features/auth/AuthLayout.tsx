import type { ReactNode } from 'react'
import { Leaf, LockKeyhole, Moon, Sun } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTheme } from '../../app/providers/ThemeProvider'

export function AuthLayout({ title, eyebrow, description, children }: {
  title: string
  eyebrow: string
  description: string
  children: ReactNode
}) {
  const { theme, toggleTheme } = useTheme()

  return (
    <main className="auth-page">
      <button
        className="icon-button auth-theme-toggle"
        type="button"
        onClick={toggleTheme}
        aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
      >
        {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
      </button>

      <section className="auth-intro" aria-label="FarmPro introduction">
        <Link className="brand brand-large" to="/sign-in" aria-label="FarmPro sign in">
          <span className="brand-mark"><Leaf size={24} strokeWidth={2.1} /></span>
          <span>Farm<span className="brand-accent">Pro</span></span>
        </Link>
        <div className="auth-intro-copy">
          <p className="eyebrow eyebrow-light">A clearer view of your farm</p>
          <h1>Good records make for<br className="desktop-break" /> better days in the field.</h1>
          <p className="intro-description">
            Bring the everyday work of your farm into one calm, organized place.
          </p>
        </div>
        <div className="intro-note">
          <span className="intro-note-icon"><LockKeyhole size={17} /></span>
          <span>Your farm information stays private to your account.</span>
        </div>
        <div className="auth-landscape" aria-hidden="true">
          <span className="sun-disc" />
          <span className="hill hill-back" />
          <span className="hill hill-front" />
          <span className="field-line field-line-one" />
          <span className="field-line field-line-two" />
        </div>
      </section>

      <section className="auth-panel" aria-labelledby="auth-heading">
        <div className="auth-card">
          <div className="auth-card-heading">
            <span className="brand-mark brand-mark-small"><Leaf size={18} /></span>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id="auth-heading">{title}</h2>
            <p>{description}</p>
          </div>
          {children}
        </div>
      </section>
    </main>
  )
}
