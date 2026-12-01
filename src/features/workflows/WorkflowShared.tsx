import { AlertCircle, CircleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

export interface WorkflowValidationItem {
  id: string
  label: string
  message: string | undefined
}

export function WorkflowValidationSummary({
  items,
  title,
  visible,
}: {
  items: WorkflowValidationItem[]
  title: string
  visible: boolean
}) {
  const summaryRef = useRef<HTMLDivElement>(null)
  const invalidItems = items.filter(
    (item): item is WorkflowValidationItem & { message: string } => Boolean(item.message),
  )

  useEffect(() => {
    if (visible && invalidItems.length > 0) summaryRef.current?.focus()
  }, [invalidItems.length, visible])

  if (!visible || invalidItems.length === 0) return null

  return (
    <div className="workflow-error-summary" role="alert" tabIndex={-1} ref={summaryRef}>
      <strong>{title}</strong>
      <ul>
        {invalidItems.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`}>{item.label}: {item.message}</a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function WorkflowBanner({ demoMode }: { demoMode: boolean }) {
  if (!demoMode) return null
  return (
    <div className="livestock-demo-banner" role="note">
      <CircleAlert size={18} aria-hidden="true" />
      <p><strong>Development demo data.</strong> Changes stay in this local browser preview and are never sent to Supabase.</p>
    </div>
  )
}

export function WorkflowPage({
  demoMode,
  title,
  description,
  action,
  children,
}: {
  demoMode: boolean
  title: string
  description: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="sales-page livestock-page workflow-page">
      <WorkflowBanner demoMode={demoMode} />
      <header className="livestock-heading sales-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
        {action}
      </header>
      {children}
    </div>
  )
}

export function WorkflowError({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry?: () => void
}) {
  return (
    <section className="livestock-error" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div><h3>{title}</h3><p>{message}</p></div>
      {onRetry && <button className="button button-secondary" type="button" onClick={onRetry}>Try again</button>}
    </section>
  )
}

export function WorkflowLoading({ label }: { label: string }) {
  return (
    <section className="livestock-loading" aria-label={`Loading ${label}`} aria-live="polite">
      <span className="livestock-skeleton livestock-skeleton-wide" />
      <span className="livestock-skeleton" />
      <span className="livestock-skeleton" />
    </section>
  )
}

export function WorkflowEmpty({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <section className="livestock-empty">
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </section>
  )
}

export function localDateToday() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function fieldError(issues: { path: PropertyKey[]; message: string }[], field: string) {
  return issues.find((issue) => issue.path[0] === field)?.message
}
