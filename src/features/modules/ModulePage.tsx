import { ArrowLeft, CircleDashed } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { AppModule } from './modules'

export function ModulePage({ module, dashboardPath = '/dashboard' }: { module: AppModule; dashboardPath?: string }) {
  const Icon = module.icon

  return (
    <section className="module-placeholder content-card">
      <span className="module-placeholder-icon"><Icon size={24} aria-hidden="true" /></span>
      <p className="eyebrow">FarmPro workspace</p>
      <h2>{module.title}</h2>
      <p className="empty-description">{module.description}</p>
      <div className="placeholder-rule" />
      <p className="muted-copy">This module’s records and workflows have not been connected yet. No example data is shown.</p>
      <Link className="text-link" to={dashboardPath}><ArrowLeft size={16} aria-hidden="true" /> Back to dashboard</Link>
    </section>
  )
}

export function NotFoundPage({ dashboardPath = '/dashboard' }: { dashboardPath?: string }) {
  return (
    <section className="module-placeholder content-card">
      <span className="module-placeholder-icon"><CircleDashed size={24} aria-hidden="true" /></span>
      <p className="eyebrow">Page not found</p>
      <h2>This page isn’t available.</h2>
      <Link className="text-link" to={dashboardPath}><ArrowLeft size={16} aria-hidden="true" /> Back to dashboard</Link>
    </section>
  )
}
