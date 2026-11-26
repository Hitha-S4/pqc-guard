/**
 * Findings: the team's triage board. One row per TLS endpoint.
 *
 * Triage edits (status, assignee, note) are plain record writes; the
 * findings schema's `writableFields` is what stops a member from touching the
 * scanner's verdict. Each change is also logged to `activity`, and the
 * presence room shows who else is looking at the same endpoint, so two people
 * don't fix the same thing.
 */

import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  useAuth,
  useMutations,
  usePresenceRoom,
  useQuery,
  useUserLookup,
  useUsers,
  type RecordData,
} from 'deepspace'
import {
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  cn,
  useToast,
} from '../../components/ui'
import { PageHeader, PostureBadge, POSTURE_ORDER, RiskLabel, SectionTitle, timeAgo } from '../../components/pqc/meta'
import { POSTURE_LABEL, RISK_ORDER, type Posture, type Risk } from '../../domain/pqc'
import { STATUS_LABEL, TRIAGE_STATUSES, type TriageStatus } from '../../domain/reconcile'
import type { Activity } from '../../schemas/activity-schema'
import type { Finding } from '../../schemas/findings-schema'

const ALL = '__all__'
const UNASSIGNED = '__none__'

type Row = RecordData<Finding>

function useTriage() {
  const findings = useMutations<Finding>('findings')
  const activity = useMutations<Activity>('activity')
  const { error } = useToast()
  return {
    ready: findings.ready && activity.ready,
    async change(row: Row, patch: Partial<Pick<Finding, 'status' | 'assigneeId' | 'note'>>, message: string) {
      // Re-picking the current value in a select still fires a change; don't log no-ops.
      const keys = Object.keys(patch) as (keyof typeof patch)[]
      if (keys.every((k) => (row.data[k] ?? '') === (patch[k] ?? ''))) return
      try {
        await findings.putConfirmed(row.recordId, patch)
        activity.create({ findingId: row.recordId, endpointKey: row.data.endpointKey, kind: 'triage', message })
      } catch (e) {
        error('Change not saved', e instanceof Error ? e.message : String(e))
      }
    },
  }
}

export default function FindingsPage() {
  const [params, setParams] = useSearchParams()
  const { records, status } = useQuery<Finding>('findings', { limit: 1000 })
  const [query, setQuery] = useState('')
  const posture = params.get('posture') ?? ALL
  const statusFilter = params.get('status') ?? 'active'
  const selectedId = params.get('f')
  const { peers, connected, updateState } = usePresenceRoom('findings')

  // Re-send after (re)connecting: a state update sent before the socket is
  // open is dropped, so a deep link straight to a finding was invisible.
  useEffect(() => {
    if (connected) updateState({ viewing: selectedId ?? null })
  }, [selectedId, connected, updateState])

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null || value === ALL) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return records
      .filter((r) => posture === ALL || r.data.posture === posture)
      .filter((r) =>
        statusFilter === ALL
          ? true
          : statusFilter === 'active'
            ? r.data.status === 'open' || r.data.status === 'in_progress'
            : r.data.status === statusFilter,
      )
      .filter((r) => !q || r.data.endpointKey.includes(q) || (r.data.groupName ?? '').toLowerCase().includes(q))
      .sort(
        (a, b) =>
          RISK_ORDER[a.data.risk as Risk] - RISK_ORDER[b.data.risk as Risk] ||
          b.data.sessions - a.data.sessions ||
          a.data.endpointKey.localeCompare(b.data.endpointKey),
      )
  }, [records, posture, statusFilter, query])

  const selected = records.find((r) => r.recordId === selectedId) ?? null
  const viewersOf = (id: string) => peers.filter((p) => p.state.viewing === id)

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto px-4 py-8 md:px-8">
        <PageHeader index="02 / Findings" title="The ledger">
          <p className="max-w-sm text-sm text-muted-foreground">One line per TLS endpoint, worst first. Rescans update lines in place.</p>
        </PageHeader>

        <div className="mb-4 mt-4 flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by host or group"
            className="w-56"
          />
          <Select value={posture} onValueChange={(v) => setParam('posture', v)}>
            <SelectTrigger className="h-9 w-40" aria-label="Posture">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All postures</SelectItem>
              {POSTURE_ORDER.map((p) => (
                <SelectItem key={p} value={p}>
                  {POSTURE_LABEL[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => setParam('status', v === 'active' ? null : v)}>
            <SelectTrigger className="h-9 w-40" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Needs work</SelectItem>
              <SelectItem value={ALL}>Any status</SelectItem>
              {TRIAGE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
            {rows.length} of {records.length}
          </span>
        </div>

        {status === 'loading' ? (
          <p className="text-sm text-muted-foreground">Loading findings…</p>
        ) : rows.length === 0 ? (
          <div className="border-y border-border py-10 text-sm text-muted-foreground">
            {records.length === 0 ? 'No findings yet. Upload a scan on the Overview page.' : 'Nothing matches these filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-t border-foreground text-left text-sm">
              <thead className="border-b border-foreground font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-normal">Endpoint</th>
                  <th className="px-3 py-2 font-normal">Posture</th>
                  <th className="hidden px-3 py-2 font-normal md:table-cell">Key exchange</th>
                  <th className="px-3 py-2 font-normal">Risk</th>
                  <th className="hidden px-3 py-2 font-normal lg:table-cell">Sessions safe</th>
                  <th className="px-3 py-2 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const viewers = viewersOf(r.recordId)
                  return (
                    <tr
                      key={r.recordId}
                      data-testid="finding-row"
                      onClick={() => setParam('f', r.recordId)}
                      className={cn('cursor-pointer border-b border-border hover:bg-muted', selectedId === r.recordId && 'bg-muted shadow-[inset_3px_0_0_var(--color-ink-red)]')}
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[13px] text-foreground">{r.data.endpointKey}</span>
                          {r.data.regressed ? (
                            <span className="font-mono text-[10px] uppercase tracking-wide text-ink-red">regressed</span>
                          ) : null}
                          {viewers.length > 0 && (
                            <span className="text-[11px] italic text-muted-foreground" title={viewers.map((v) => v.userName).join(', ')}>
                              {viewers[0].userName.split(' ')[0]} here
                              {viewers.length > 1 ? ` +${viewers.length - 1}` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <PostureBadge posture={r.data.posture} />
                      </td>
                      <td className="hidden px-3 py-2.5 text-xs text-muted-foreground md:table-cell">
                        {r.data.groupName || (r.data.confidence === 'inferred' ? 'not logged' : '—')}
                        {r.data.tlsVersion ? ` · ${r.data.tlsVersion}` : ''}
                      </td>
                      <td className="px-3 py-2.5">
                        <RiskLabel risk={r.data.risk} />
                      </td>
                      <td className="hidden px-3 py-2.5 text-xs tabular-nums text-muted-foreground lg:table-cell">
                        {r.data.protectedSessions}/{r.data.sessions}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-foreground">{STATUS_LABEL[r.data.status]}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <FindingDrawer
          key={selected.recordId}
          row={selected}
          viewers={viewersOf(selected.recordId).map((v) => v.userName)}
          onClose={() => setParam('f', null)}
        />
      )}
    </div>
  )
}

function FindingDrawer({ row, viewers, onClose }: { row: Row; viewers: string[]; onClose: () => void }) {
  const d = row.data
  const { isSignedIn } = useAuth()
  const { users } = useUsers()
  const { getName } = useUserLookup()
  const triage = useTriage()
  const [note, setNote] = useState(d.note ?? '')
  const { records: history } = useQuery<Activity>('activity', {
    where: { findingId: row.recordId },
    orderBy: 'createdAt',
    orderDir: 'desc',
    limit: 30,
  })
  const canEdit = isSignedIn && triage.ready

  return (
    <aside
      aria-label={`Finding ${d.endpointKey}`}
      className="fixed inset-y-0 right-0 z-30 w-full max-w-md overflow-y-auto border-l border-foreground bg-card p-6 md:static md:z-auto md:w-[400px] md:shrink-0"
    >
      <div className="mb-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Endpoint</p>
          <p className="break-all font-serif text-xl font-semibold text-foreground">{d.endpointKey}</p>
          <p className="text-xs text-muted-foreground">
            {d.ip ? `${d.ip} · ` : ''}last seen {timeAgo(d.lastSeen)}
          </p>
        </div>
        <button type="button" onClick={onClose} className="shrink-0 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Close
        </button>
      </div>

      {viewers.length > 0 && (
        <p className="mb-3 border-l-2 border-ink-red pl-2 text-xs text-foreground">
          {viewers.join(', ')} also has this open
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PostureBadge posture={d.posture as Posture} />
        <RiskLabel risk={d.risk as Risk} />
        {d.confidence === 'inferred' && <span className="text-xs text-muted-foreground">(inferred)</span>}
      </div>

      <dl className="mb-5 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 border-y border-border py-3 text-xs">
        <dt className="text-muted-foreground">TLS version</dt>
        <dd className="text-foreground">{d.tlsVersion || '—'}</dd>
        <dt className="text-muted-foreground">Key exchange</dt>
        <dd className="text-foreground">{d.groupName || 'not logged'}</dd>
        <dt className="text-muted-foreground">Cipher</dt>
        <dd className="break-all text-foreground">{d.cipher || '—'}</dd>
        <dt className="text-muted-foreground">Cert signature</dt>
        <dd className="text-foreground">
          {d.sigAlg || '—'}
          {d.pqcSignature ? ' (post-quantum)' : ''}
        </dd>
        <dt className="text-muted-foreground">Sessions</dt>
        <dd className="text-foreground">
          {d.protectedSessions} of {d.sessions} quantum-safe
        </dd>
      </dl>

      <section className="mb-4 space-y-2">
        <SectionTitle>Why it matters</SectionTitle>
        <p className="font-serif text-[15px] leading-relaxed text-foreground">{d.reason}</p>
        <div className="pt-2" />
        <SectionTitle>What to change</SectionTitle>
        <p className="font-serif text-[15px] leading-relaxed text-foreground">{d.remediation}</p>
      </section>

      <section className="mb-5 space-y-3 pt-2">
        <SectionTitle>Triage</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Status</span>
            <Select
              value={d.status}
              onValueChange={(v) =>
                triage.change(row, { status: v as TriageStatus }, `Status ${STATUS_LABEL[d.status]} → ${STATUS_LABEL[v as TriageStatus]}`)
              }
              disabled={!canEdit}
            >
              <SelectTrigger className="h-9" aria-label="Triage status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TRIAGE_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Owner</span>
            <Select
              value={d.assigneeId || UNASSIGNED}
              onValueChange={(v) => {
                const id = v === UNASSIGNED ? '' : v
                triage.change(row, { assigneeId: id }, id ? `Assigned to ${getName(id) ?? 'a teammate'}` : 'Unassigned')
              }}
              disabled={!canEdit}
            >
              <SelectTrigger className="h-9" aria-label="Owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Team note</span>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Owner, ticket link, why the risk is accepted…"
            disabled={!canEdit}
          />
        </label>
        <button
          type="button"
          disabled={!canEdit || note === (d.note ?? '')}
          onClick={() => triage.change(row, { note }, 'Updated the note')}
          className="bg-foreground px-4 py-1.5 text-sm font-semibold text-background hover:bg-ink-red disabled:opacity-40"
        >
          Save note
        </button>
      </section>

      <section>
        <SectionTitle>History</SectionTitle>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">No activity yet.</p>
        ) : (
          <ol className="space-y-2">
            {history.map((h) => (
              <li key={h.recordId} className="border-l border-border pl-3 text-xs">
                <span className="text-foreground">{h.data.message}</span>
                <span className="block text-muted-foreground">
                  {h.data.kind === 'scan' ? 'Scanner' : (getName(h.createdBy) ?? 'Someone')} · {timeAgo(h.createdAt)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </aside>
  )
}
