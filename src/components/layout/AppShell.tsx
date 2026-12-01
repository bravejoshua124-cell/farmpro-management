import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Leaf,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../../app/providers/AuthProvider'
import { useFarm } from '../../app/providers/FarmProvider'
import { useTheme } from '../../app/providers/ThemeProvider'
import { appModules } from '../../features/modules/modules'

export function AppShell({ children, demoMode = false }: { children: ReactNode; demoMode?: boolean }) {
  const { user, signOut } = useAuth()
  const { farm, status } = useFarm()
  const { theme, toggleTheme } = useTheme()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountError, setAccountError] = useState<string | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const navigationRef = useRef<HTMLElement>(null)
  const modulePath = demoMode
    ? location.pathname.replace(/^\/dashboard-demo/, '') || '/dashboard'
    : location.pathname === '/onboarding' ? '/farms' : location.pathname
  const dashboardPath = demoMode ? '/dashboard-demo' : '/dashboard'
  const activeModule = appModules.find((module) => (
    module.path === modulePath || modulePath.startsWith(`${module.path}/`)
  ))

  useEffect(() => {
    if (!menuOpen) return
    navigationRef.current?.querySelector<HTMLAnchorElement>('a')?.focus()
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  const closeMenu = () => {
    setMenuOpen(false)
    menuButtonRef.current?.focus()
  }

  const handleSignOut = async () => {
    setAccountError(null)
    try {
      await signOut()
    } catch (cause) {
      setAccountError(cause instanceof Error ? cause.message : 'Could not sign out. Try again.')
    }
  }

  const initials = user?.email?.slice(0, 1).toUpperCase() ?? 'F'

  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {menuOpen && <button className="mobile-scrim" type="button" aria-label="Close navigation" onClick={closeMenu} />}

      <aside className={`app-sidebar ${menuOpen ? 'app-sidebar-open' : ''}`} id="app-sidebar">
        <div className="sidebar-top">
          <NavLink className="brand" to={dashboardPath} onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><Leaf size={22} strokeWidth={2.1} /></span>
            <span>Farm<span className="brand-accent">Pro</span></span>
          </NavLink>
          <button className="icon-button sidebar-close" type="button" onClick={closeMenu} aria-label="Close navigation">
            <X size={20} />
          </button>
        </div>

        <p className="nav-label">YOUR FARM</p>
        <nav className="primary-navigation" aria-label="Main navigation" ref={navigationRef}>
          {appModules.map((module) => {
            const Icon = module.icon
            return (
              <NavLink
                className={({ isActive }) => `nav-link${isActive || (
                  !demoMode && module.path === '/farms' && location.pathname === '/onboarding'
                ) ? ' nav-link-active' : ''}`}
                key={module.path}
                to={demoMode ? `${dashboardPath}${module.path}` : module.path}
                end={module.path === '/dashboard'}
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                <span>{module.shortTitle}</span>
                {module.path === '/dashboard' && <span className="nav-current-dot" aria-hidden="true" />}
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <span className="tip-mark"><Leaf size={16} /></span>
            <p>Good records grow<br />with your farm.</p>
          </div>
          <div className="account-row">
            <span className="avatar" aria-hidden="true">{demoMode ? 'D' : initials}</span>
            <span className="account-email" title={demoMode ? 'Development preview' : user?.email ?? undefined}>
              {demoMode ? 'Development preview' : user?.email ?? 'FarmPro account'}
            </span>
          </div>
          <div className={`account-actions${demoMode ? ' account-actions-single' : ''}`}>
            <button className="account-action" type="button" onClick={toggleTheme}>
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
              <span>Use {theme === 'light' ? 'dark' : 'light'} theme</span>
            </button>
            {!demoMode && <button className="account-action" type="button" onClick={() => void handleSignOut()}>
              <LogOut size={17} /><span>Sign out</span>
            </button>}
          </div>
          {accountError && <p className="sidebar-error" role="alert">{accountError}</p>}
        </div>
      </aside>

      <div className="app-main-column">
        <header className="app-topbar">
          <div className="topbar-title-group">
            <button
              ref={menuButtonRef}
              className="icon-button mobile-menu-button"
              type="button"
              aria-label="Open navigation"
              aria-expanded={menuOpen}
              aria-controls="app-sidebar"
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={21} />
            </button>
            <div>
              <p className="topbar-eyebrow">{demoMode ? 'Development preview' : 'Farm workspace'}</p>
              <h1>{activeModule?.title ?? 'FarmPro'}</h1>
            </div>
          </div>
          <div className="farm-context-pill" aria-live="polite" aria-label="Your farm">
            <Leaf size={17} aria-hidden="true" />
            <span>{status === 'loading' ? 'Loading farm…' : farm?.name ?? 'Farm setup needed'}</span>
          </div>
        </header>

        <main className="page-content" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
