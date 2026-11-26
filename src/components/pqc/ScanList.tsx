/**
 * Recent scans with live job progress. Progress comes from the shared job
 * room, so every teammate sees the same bar; final numbers come from the
 * `scans` row the job writes.
 */

import { useJobs, useQuery, useUserLookup, type RecordData } from 'deepspace'
import { SCOPE_ID } from '../../constants'
import type { Scan } from '../../schemas/scans-schema'
import { timeAgo } from './meta'

function StateTag({ status }: { status: Scan['status'] }) {
  const label = status === 'done' ? 'done' : status === 'error' ? 'failed' : status === 'parsing' ? 'reading' : 'queued'
  const tone = status === 'error' ? 'text-ink-red' : status === 'done' ? 'text-muted-foreground' : 'text-foreground'
  return <span className={`font-mono text-[11px] uppercase tracking-wide ${tone}`}>{label}</span>
}

export function ScanList() {
  const { records, status } = useQuery<Scan>('scans', { orderBy: 'createdAt', orderDir: 'desc', limit: 8 })
  const { getJob, retry } = useJobs(SCOPE_ID)
  const { getName } = useUserLookup()

  if (status === 'loading') return <p className="py-3 text-sm text-muted-foreground">Loading scans…</p>
  if (records.length === 0) return <p className="py-3 text-sm text-muted-foreground">Nothing uploaded yet.</p>

  return (
    <ul>
      {records.map((r: RecordData<Scan>) => {
        const s = r.data
        const job = s.jobId ? getJob(s.jobId) : undefined
        const running = s.status === 'queued' || s.status === 'parsing'
        const pct = Math.round((job?.progress ?? 0.02) * 100)
        return (
          <li key={r.recordId} className="border-b border-border py-2.5" data-testid="scan-row">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate font-mono text-[13px] text-foreground">{s.name}</p>
              <StateTag status={s.status} />
            </div>
            <p className="text-xs text-muted-foreground">
              {getName(r.createdBy) ?? 'Someone'}, {timeAgo(r.createdAt)} · {s.format === 'eve' ? 'Suricata EVE' : 'CSV'}
            </p>
            {running && (
              <div className="mt-2">
                <div className="h-1 bg-muted">
                  <div className="h-full bg-foreground transition-[width] duration-500" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {pct}% · {job?.progressMessage ?? 'waiting for the analyzer'}
                </p>
              </div>
            )}
            {s.status === 'done' && (
              <p className="mt-1 text-xs text-foreground">
                {s.endpoints} endpoints, {s.sessions} handshakes, {s.safeEndpoints} quantum-safe
                {s.newFindings ? `; ${s.newFindings} new` : ''}
                {s.fixedByScan ? `; ${s.fixedByScan} verified fixed` : ''}
                {s.regressions ? `; ${s.regressions} regressed` : ''}
                {s.skipped ? `; ${s.skipped} lines skipped` : ''}
              </p>
            )}
            {s.status === 'error' && (
              <p className="mt-1 text-xs text-ink-red">
                {s.error}
                {job?.status === 'failed' && (
                  <button type="button" className="ml-2 text-foreground underline underline-offset-2" onClick={() => retry(job.id)}>
                    Retry
                  </button>
                )}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
