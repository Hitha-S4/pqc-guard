import type { Posture, Risk } from '../../domain/pqc'
import { POSTURE_LABEL } from '../../domain/pqc'
import { cn } from '../ui'

/** Fixed meaning per color, used by badges, the estate bar and the landing page. */
export const POSTURE_COLOR: Record<Posture, string> = {
  pqc: 'var(--color-posture-pqc)',
  hybrid: 'var(--color-posture-hybrid)',
  classical: 'var(--color-posture-classical)',
  legacy: 'var(--color-posture-legacy)',
  unknown: 'var(--color-posture-unknown)',
}

export const POSTURE_ORDER: Posture[] = ['legacy', 'classical', 'unknown', 'hybrid', 'pqc']

const RISK_COLOR: Record<Risk, string> = {
  critical: 'var(--color-posture-legacy)',
  high: 'var(--color-posture-classical)',
  medium: 'var(--color-posture-unknown)',
  low: 'var(--color-posture-hybrid)',
}

export function PostureBadge({ posture, className }: { posture: Posture; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wide text-foreground', className)}>
      <span className="size-2" style={{ backgroundColor: POSTURE_COLOR[posture] }} aria-hidden />
      {POSTURE_LABEL[posture]}
    </span>
  )
}

export function RiskLabel({ risk }: { risk: Risk }) {
  return (
    <span className="font-mono text-[11px] uppercase tracking-wide" style={{ color: RISK_COLOR[risk] }}>
      {risk}
    </span>
  )
}

export function PageHeader({ index, title, children }: { index: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="border-b border-border pb-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{index}</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-[28px] font-semibold leading-tight text-foreground">{title}</h1>
        {children}
      </div>
    </header>
  )
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between border-b border-foreground pb-1.5">
      <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-foreground">{children}</h2>
      {aside}
    </div>
  )
}

export function timeAgo(iso?: string): string {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
