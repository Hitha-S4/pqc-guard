/**
 * Settings: account, plus (for admins) the analyst's guidance library status.
 * Reached at /settings; (protected)/_layout.tsx wraps it in <AuthGate>.
 */

import { useState } from 'react'
import { getAuthToken, signOut, useUser } from 'deepspace'
import { useToast } from '@/components/ui'
import { PageHeader, SectionTitle } from '@/components/pqc/meta'
import { GUIDANCE_DOCS } from '../../../guidance/docs'

interface SyncResult {
  added: string[]
  present: number
  statuses: Record<string, string>
}

function GuidanceLibrary() {
  const { error } = useToast()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SyncResult | null>(null)

  async function sync() {
    setBusy(true)
    try {
      const token = await getAuthToken()
      const res = await fetch('/api/actions/sync-guidance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: '{}',
      })
      const json = (await res.json()) as { success: boolean; data?: SyncResult; error?: string }
      if (!json.success || !json.data) throw new Error(json.error ?? `HTTP ${res.status}`)
      setResult(json.data)
    } catch (e) {
      error('Sync failed', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const statusOf = (file: string) => {
    if (!result) return null
    if (result.added.includes(file)) return 'uploaded, indexing'
    const key = Object.keys(result.statuses).find((k) => k === file || k.endsWith(`/${file}`))
    return key ? result.statuses[key] : 'missing'
  }

  return (
    <section className="mt-10">
      <SectionTitle>Analyst reference library</SectionTitle>
      <p className="mt-2 text-sm text-muted-foreground">
        Reference docs the assistant searches before making claims about standards or fixes. They are synced to the
        app's managed knowledge base hourly and after each scan.
      </p>
      <ul className="mt-3 text-sm">
        {GUIDANCE_DOCS.map((d) => (
          <li key={d.file} className="flex items-baseline justify-between gap-3 border-b border-border py-2">
            <span>{d.title}</span>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">{statusOf(d.file) ?? d.file}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => void sync()}
        disabled={busy}
        className="mt-4 bg-foreground px-4 py-1.5 text-sm font-semibold text-background hover:bg-ink-red disabled:opacity-40"
      >
        {busy ? 'Checking…' : 'Check and sync now'}
      </button>
    </section>
  )
}

async function callAction<T>(name: string): Promise<T> {
  const token = await getAuthToken()
  const res = await fetch(`/api/actions/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: '{}',
  })
  const json = (await res.json()) as { success: boolean; data?: T; error?: string }
  if (!json.success || json.data === undefined) throw new Error(json.error ?? `HTTP ${res.status}`)
  return json.data
}

function ClearLedger() {
  const { error, success } = useToast()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    try {
      const d = await callAction<Record<string, number>>('reset-ledger')
      success('Ledger cleared', `${d.findings ?? 0} findings, ${d.scans ?? 0} scans and ${d.activity ?? 0} history entries removed.`)
    } catch (e) {
      error('Could not clear the ledger', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setArmed(false)
    }
  }

  return (
    <section className="mt-10">
      <SectionTitle>Start over</SectionTitle>
      <p className="mt-2 text-sm text-muted-foreground">
        Removes every scan, finding and history entry for the whole team. Uploaded logs stay in each person's private
        storage. This cannot be undone.
      </p>
      {armed ? (
        <div className="mt-4 flex items-center gap-4">
          <button
            type="button"
            onClick={() => void run()}
            disabled={busy}
            className="bg-ink-red px-4 py-1.5 text-sm font-semibold text-background disabled:opacity-40"
          >
            {busy ? 'Clearing…' : 'Yes, clear everything'}
          </button>
          <button type="button" onClick={() => setArmed(false)} className="text-sm underline underline-offset-4">
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setArmed(true)}
          className="mt-4 border border-ink-red px-4 py-1.5 text-sm font-semibold text-ink-red hover:bg-ink-red hover:text-background"
        >
          Clear the ledger
        </button>
      )}
    </section>
  )
}

export default function SettingsPage() {
  const { user } = useUser()

  return (
    <div className="min-h-full text-foreground">
      <div className="mx-auto max-w-2xl px-4 py-8 md:px-8">
        <PageHeader index="03 / Settings" title="Account" />

        <section className="mt-6">
          <SectionTitle>You</SectionTitle>
          <dl className="grid grid-cols-[6rem_1fr] gap-y-2 pt-2 text-sm">
            <div className="contents">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="text-foreground">{user?.name ?? '—'}</dd>
            </div>
            <div className="contents">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="text-foreground">{user?.email ?? '—'}</dd>
            </div>
            <div className="contents">
              <dt className="text-muted-foreground">Role</dt>
              <dd className="capitalize text-foreground">{user?.role ?? '—'}</dd>
            </div>
          </dl>
          <button type="button" className="mt-5 text-sm underline underline-offset-4 hover:text-ink-red" onClick={() => signOut()}>
            Sign out
          </button>
        </section>

        {user?.role === 'admin' && (
          <>
            <GuidanceLibrary />
            <ClearLedger />
          </>
        )}
      </div>
    </div>
  )
}
