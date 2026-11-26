/**
 * Upload a TLS log → private file storage → `scans` row → `analyze-scan` job.
 *
 * The raw log goes to the uploader's own folder (`useR2Files()` default
 * 'self' scope): network logs are sensitive, so teammates see the derived
 * findings, never the raw file.
 */

import { useRef, useState, type DragEvent } from 'react'
import { useJobs, useMutations, useR2Files } from 'deepspace'
import { cn, useToast } from '../ui'
import { SCOPE_ID } from '../../constants'
import { detectFormat } from '../../domain/parse'
import type { Scan } from '../../schemas/scans-schema'

const MAX_BYTES = 20 * 1024 * 1024

const SAMPLES = [
  { path: '/samples/demo-eve.json', name: 'demo-eve.json', label: 'the sample Suricata log' },
  { path: '/samples/demo-rescan.csv', name: 'demo-rescan.csv', label: 'the sample rescan' },
]

export function UploadPanel({ disabled }: { disabled?: boolean }) {
  const { upload } = useR2Files()
  const { createConfirmed, put, ready } = useMutations<Scan>('scans')
  const { enqueue, connected } = useJobs(SCOPE_ID)
  const { error, success } = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const canSubmit = ready && connected && !busy && !disabled

  async function submit(file: File, label = file.name) {
    if (file.size > MAX_BYTES) {
      error('File too large', 'Logs up to 20 MB are supported. Split larger files and upload the parts.')
      return
    }
    setBusy(label)
    try {
      const head = await file.slice(0, 4096).text()
      const format = detectFormat(head)
      const safeName = file.name.replace(/[^\w.-]+/g, '_').slice(0, 80)
      const up = await upload(file, file.name, { key: `scans/${Date.now()}-${safeName}` })
      if (!up.success || !up.key) throw new Error(up.error ?? 'Upload failed')

      // Confirmed create: the job must not start before the row exists.
      const scanId = await createConfirmed({
        name: file.name.replace(/\.[^.]+$/, ''),
        format,
        fileKey: up.key,
        fileName: file.name,
        sizeBytes: file.size,
      })
      const jobId = await enqueue('analyze-scan', { scanId }, { maxAttempts: 2 })
      await put(scanId, { jobId })
      success('Scan queued', `${file.name} is being analyzed. Findings appear for everyone as they are saved.`)
    } catch (e) {
      error('Could not start the scan', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function submitSample(sample: (typeof SAMPLES)[number]) {
    const res = await fetch(sample.path)
    if (!res.ok) {
      error('Sample unavailable', `Could not load ${sample.path}`)
      return
    }
    const blob = await res.blob()
    await submit(new File([blob], sample.name, { type: blob.type || 'text/plain' }), sample.label)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file && canSubmit) void submit(file)
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn('border border-dashed border-input px-4 py-5 transition-colors', dragging && 'border-foreground bg-muted')}
      >
        <p className="text-sm text-foreground">{busy ? `Uploading ${busy}…` : 'Drop a TLS log here, or'}</p>
        <input
          ref={inputRef}
          type="file"
          accept=".json,.jsonl,.log,.csv,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void submit(f)
          }}
        />
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => inputRef.current?.click()}
          className="mt-2 bg-foreground px-4 py-1.5 text-sm font-semibold text-background hover:bg-ink-red disabled:opacity-40"
        >
          Choose a file
        </button>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Suricata EVE JSON with TLS events, or a CSV with host, port, tls_version and group columns. 20 MB max. The raw
          file stays in your private storage; the team sees only the findings.
        </p>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        No log handy? Load{' '}
        {SAMPLES.map((s, i) => (
          <span key={s.path}>
            {i > 0 && ', then '}
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void submitSample(s)}
              className="text-foreground underline underline-offset-2 hover:text-ink-red disabled:opacity-40"
            >
              {s.label.toLowerCase()}
            </button>
          </span>
        ))}
        .
      </p>
    </div>
  )
}
