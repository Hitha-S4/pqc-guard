/**
 * Background jobs, run by AppJobRoom (worker.ts).
 *
 * analyze-scan: read an uploaded TLS log from the uploader's private file
 * storage, classify every endpoint, and merge the verdicts into the shared
 * `findings` collection. Progress streams to every open dashboard through
 * the job room; results land as records, so the board updates live.
 *
 * A job (not a request handler) because a large EVE file can take longer
 * than a request is allowed to run, and because the team should see one
 * shared progress bar rather than one person's spinner. Every write is an
 * upsert keyed by endpoint, so a retry after a crash is safe.
 */

import { appFiles, type Job, type JobContext } from 'deepspace/worker'
import type { Env } from '../worker'
import { findingIdFor } from './domain/ids'
import { isQuantumSafe } from './domain/pqc'
import { parseLog, summarizeEndpoints, type LogFormat } from './domain/parse'
import { reconcile, type TriageStatus } from './domain/reconcile'
import type { Activity } from './schemas/activity-schema'
import type { Finding } from './schemas/findings-schema'
import type { Scan } from './schemas/scans-schema'
import { appRecords } from './server/app-records'
import { ensureGuidance } from './server/guidance'

export interface AnalyzeScanPayload {
  scanId: string
}

export interface AnalyzeScanResult {
  endpoints: number
  sessions: number
  newFindings: number
  fixedByScan: number
  regressions: number
}

/** Logs above this are refused rather than risking the Worker's memory limit. */
export const MAX_LOG_BYTES = 20 * 1024 * 1024

export async function runJob(job: Job, ctx: JobContext, env: Env): Promise<unknown> {
  switch (job.type) {
    case 'analyze-scan':
      return analyzeScan(job.payload as AnalyzeScanPayload, ctx, env)
    default:
      throw new Error(`Unknown job type: ${job.type}`)
  }
}

async function analyzeScan(
  payload: AnalyzeScanPayload,
  ctx: JobContext,
  env: Env,
): Promise<AnalyzeScanResult> {
  const records = appRecords(env)
  const scanId = payload?.scanId
  if (typeof scanId !== 'string' || !scanId) throw new Error('analyze-scan needs a scanId')

  const scan = await records.get<Scan>('scans', scanId)
  if (!scan) throw new Error(`Scan ${scanId} not found`)

  try {
    await records.update<Scan>('scans', scanId, { status: 'parsing', error: '' })
    ctx.progress(0.05, 'Reading upload')

    if ((scan.data.sizeBytes ?? 0) > MAX_LOG_BYTES) {
      throw new Error(`Log is larger than ${MAX_LOG_BYTES / 1024 / 1024} MB; split it and upload the parts.`)
    }
    // The file lives in the uploader's private folder. `createdBy` is
    // stamped by the server, so this cannot be pointed at someone else's files.
    const files = appFiles(env, { scope: 'self', userId: scan.createdBy })
    const res = await files.download(scan.data.fileKey)
    const text = await res.text()
    if (ctx.signal.aborted) throw new Error('Canceled')

    ctx.progress(0.15, 'Parsing handshakes')
    const parsed = parseLog(text, scan.data.format as LogFormat)
    if (parsed.observations.length === 0) {
      throw new Error(
        parsed.ignored > 0
          ? `No TLS events found (${parsed.ignored} non-TLS events ignored). Is this a Suricata EVE log with TLS logging on?`
          : 'No TLS handshakes could be read from this file. Check the format (EVE JSON lines or CSV with a header).',
      )
    }
    const summaries = summarizeEndpoints(parsed.observations)
    ctx.progress(0.3, `Classified ${summaries.length} endpoints`)

    let newFindings = 0
    let fixedByScan = 0
    let regressions = 0
    for (let i = 0; i < summaries.length; i++) {
      if (ctx.signal.aborted) throw new Error('Canceled')
      const s = summaries[i]
      const id = findingIdFor(s.endpointKey)
      const prev = await records.get<Finding>('findings', id)
      const r = reconcile(
        prev ? { status: prev.data.status as TriageStatus, posture: prev.data.posture } : null,
        s.posture,
      )
      const verdict: Omit<Finding, 'status' | 'assigneeId' | 'note'> & { status: TriageStatus } = {
        endpointKey: s.endpointKey,
        host: s.host,
        ip: s.ip ?? '',
        port: s.port,
        tlsVersion: s.tlsVersion ?? '',
        groupName: s.groupName ?? '',
        cipher: s.cipher ?? '',
        sigAlg: s.sigAlg ?? '',
        posture: s.posture,
        risk: s.risk,
        confidence: s.confidence,
        pqcSignature: s.pqcSignature ? 1 : 0,
        reason: s.reason,
        remediation: s.remediation,
        sessions: s.sessions,
        protectedSessions: s.protectedSessions,
        lastSeen: s.lastSeen ?? new Date().toISOString(),
        lastScanId: scanId,
        status: r.status,
        regressed: r.regressed ? 1 : prev?.data.regressed && !isQuantumSafe(s.posture) ? 1 : 0,
      }
      if (prev) await records.update<Finding>('findings', id, verdict)
      else await records.create<Finding>('findings', verdict, id)

      if (!prev && r.status === 'open') newFindings++
      if (r.status === 'fixed' && prev && prev.data.status !== 'fixed') fixedByScan++
      if (r.regressed) regressions++
      if (r.event) {
        await records.create<Activity>('activity', {
          findingId: id,
          endpointKey: s.endpointKey,
          kind: 'scan',
          message: `${r.event} (${s.posture}${s.groupName ? `, ${s.groupName}` : ''}) in scan "${scan.data.name}"`,
          scanId,
        })
      }
      if (i % 5 === 4 || i === summaries.length - 1) {
        ctx.progress(0.3 + 0.65 * ((i + 1) / summaries.length), `Saved ${i + 1} of ${summaries.length} endpoints`)
      }
    }

    const result: AnalyzeScanResult = {
      endpoints: summaries.length,
      sessions: parsed.observations.length,
      newFindings,
      fixedByScan,
      regressions,
    }
    await records.update<Scan>('scans', scanId, {
      status: 'done',
      ...result,
      safeEndpoints: summaries.filter((s) => isQuantumSafe(s.posture)).length,
      criticalCount: summaries.filter((s) => s.risk === 'critical').length,
      highCount: summaries.filter((s) => s.risk === 'high').length,
      skipped: parsed.skipped,
      completedAt: new Date().toISOString(),
    })

    // Make sure the analyst has its reference docs. Best-effort: a knowledge
    // base hiccup must not fail a scan whose findings are already saved.
    try {
      await ensureGuidance(env)
    } catch (err) {
      console.error(`[analyze-scan] guidance sync failed: ${err instanceof Error ? err.message : err}`)
    }
    ctx.progress(1, 'Done')
    return result
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await records.update<Scan>('scans', scanId, { status: 'error', error: message.slice(0, 500) })
    throw err
  }
}
