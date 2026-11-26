import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthOverlay, useAuth, usePresence, useQuery } from 'deepspace'
import { PageHeader, PostureBadge, POSTURE_COLOR, POSTURE_ORDER, RiskLabel, SectionTitle } from '../../components/pqc/meta'
import { ScanList } from '../../components/pqc/ScanList'
import { UploadPanel } from '../../components/pqc/UploadPanel'
import { POSTURE_LABEL, RISK_ORDER, type Posture } from '../../domain/pqc'
import type { Finding } from '../../schemas/findings-schema'

function Figure({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="px-0 py-3 sm:px-5 sm:first:pl-0">
      <p className="font-serif text-[40px] leading-none tabular-nums" style={{ color: tone }}>
        {value}
      </p>
      <p className="mt-2 text-sm text-foreground">{label}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

function OnlineNow() {
  const { users, isOnline } = usePresence()
  const online = users.filter((u) => isOnline(u.id))
  if (online.length === 0) return null
  const names = online.map((u) => u.name.split(' ')[0])
  return (
    <p className="text-sm text-muted-foreground" data-testid="online-team">
      <span className="mr-1.5 inline-block size-1.5 translate-y-[-2px] bg-posture-hybrid" aria-hidden />
      {names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`} online
    </p>
  )
}

export default function OverviewPage() {
  const { isSignedIn, isLoaded } = useAuth()
  const [showAuth, setShowAuth] = useState(false)
  const { records, status } = useQuery<Finding>('findings', { limit: 1000 })

  const stats = useMemo(() => {
    const byPosture: Record<Posture, number> = { pqc: 0, hybrid: 0, classical: 0, legacy: 0, unknown: 0 }
    for (const r of records) byPosture[r.data.posture] += 1
    const total = records.length
    const urgent = records
      .filter((r) => (r.data.status === 'open' || r.data.status === 'in_progress') && (r.data.risk === 'critical' || r.data.risk === 'high'))
      .sort((a, b) => RISK_ORDER[a.data.risk] - RISK_ORDER[b.data.risk] || b.data.sessions - a.data.sessions)
    const sessions = records.reduce((n, r) => n + (r.data.sessions ?? 0), 0)
    const safeSessions = records.reduce((n, r) => n + (r.data.protectedSessions ?? 0), 0)
    return {
      byPosture,
      total,
      safePct: total ? Math.round(((byPosture.pqc + byPosture.hybrid) / total) * 100) : 0,
      urgent,
      regressions: records.filter((r) => r.data.regressed).length,
      sessionPct: sessions ? Math.round((safeSessions / sessions) * 100) : 0,
    }
  }, [records])

  if (isLoaded && !isSignedIn) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Signed out</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold leading-tight">Sign in to open your team's ledger.</h1>
        <p className="mt-3 text-muted-foreground">
          Findings, scans and the analyst are visible to members of this workspace only.
        </p>
        <button
          type="button"
          onClick={() => setShowAuth(true)}
          className="mt-6 bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-ink-red"
        >
          Sign in
        </button>
        {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <PageHeader index="01 / Overview" title="Quantum exposure, as of the latest scans">
        <OnlineNow />
      </PageHeader>

      <div className="grid grid-cols-2 border-b border-border sm:grid-cols-4 sm:divide-x sm:divide-border">
        <Figure label="Endpoints on record" value={status === 'loading' ? '–' : String(stats.total)} />
        <Figure
          label="Quantum-safe key exchange"
          value={`${stats.safePct}%`}
          note={`${stats.sessionPct}% of observed sessions`}
          tone={POSTURE_COLOR.pqc}
        />
        <Figure
          label="Open critical or high"
          value={String(stats.urgent.length)}
          tone={stats.urgent.length ? POSTURE_COLOR.legacy : undefined}
        />
        <Figure label="Regressions" value={String(stats.regressions)} note="fixed once, unsafe again" />
      </div>

      {stats.total > 0 && (
        <section className="mt-8">
          <SectionTitle>Estate by posture</SectionTitle>
          <div className="flex h-5 w-full" role="img" aria-label="Endpoints by posture">
            {POSTURE_ORDER.map((p) =>
              stats.byPosture[p] ? (
                <div
                  key={p}
                  className="h-full border-r border-background last:border-r-0"
                  style={{ width: `${(stats.byPosture[p] / stats.total) * 100}%`, backgroundColor: POSTURE_COLOR[p] }}
                  title={`${POSTURE_LABEL[p]}: ${stats.byPosture[p]}`}
                />
              ) : null,
            )}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-y-1 sm:grid-cols-5">
            {POSTURE_ORDER.map((p) => (
              <Link key={p} to={`/findings?posture=${p}&status=__all__`} className="group flex items-baseline gap-2">
                <dt>
                  <PostureBadge posture={p} className="group-hover:underline" />
                </dt>
                <dd className="font-mono text-xs tabular-nums text-muted-foreground">{stats.byPosture[p]}</dd>
              </Link>
            ))}
          </dl>
        </section>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <SectionTitle
            aside={
              <Link to="/findings" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                Full ledger
              </Link>
            }
          >
            Fix first
          </SectionTitle>
          {stats.urgent.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              {stats.total === 0
                ? 'No scans on record yet. Add a log on the right, or load the sample.'
                : 'No open critical or high endpoints.'}
            </p>
          ) : (
            <ol>
              {stats.urgent.slice(0, 7).map((r, i) => (
                <li key={r.recordId} className="border-b border-border">
                  <Link
                    to={`/findings?f=${encodeURIComponent(r.recordId)}`}
                    className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3 hover:bg-muted"
                  >
                    <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-mono text-[13px] text-foreground">{r.data.endpointKey}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{r.data.remediation}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <PostureBadge posture={r.data.posture} />
                      <RiskLabel risk={r.data.risk} />
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-10">
          <section>
            <SectionTitle>Add a scan</SectionTitle>
            <UploadPanel />
          </section>
          <section>
            <SectionTitle>Scan log</SectionTitle>
            <ScanList />
          </section>
        </aside>
      </div>
    </div>
  )
}
