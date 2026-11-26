/**
 * Merge a fresh scan verdict into a finding the team may already be triaging.
 *
 * Rescans must not wipe human decisions, but they should close the loop:
 *  - a finding the team was working on that now scans quantum-safe → fixed
 *  - a finding marked fixed/ok that scans unsafe again → reopened, flagged as a regression
 *  - everything else keeps its status, assignee, and note
 */

import { isQuantumSafe, type Posture } from './pqc'

export type TriageStatus = 'open' | 'in_progress' | 'accepted_risk' | 'fixed' | 'ok'

export const TRIAGE_STATUSES: TriageStatus[] = ['open', 'in_progress', 'accepted_risk', 'fixed', 'ok']

export const STATUS_LABEL: Record<TriageStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  accepted_risk: 'Accepted risk',
  fixed: 'Fixed',
  ok: 'No action',
}

export interface PreviousState {
  status: TriageStatus
  posture: Posture
}

export interface ReconcileResult {
  status: TriageStatus
  regressed: boolean
  /** Human-readable line for the activity log, or null when nothing changed. */
  event: string | null
}

export function reconcile(prev: PreviousState | null, posture: Posture): ReconcileResult {
  const safe = isQuantumSafe(posture)
  if (!prev) {
    return { status: safe ? 'ok' : 'open', regressed: false, event: safe ? null : 'New finding' }
  }
  const wasClosed = prev.status === 'fixed' || prev.status === 'ok'
  if (safe && !wasClosed) {
    return { status: 'fixed', regressed: false, event: 'Verified quantum-safe by rescan' }
  }
  if (!safe && wasClosed) {
    return { status: 'open', regressed: true, event: `Regression: scanned ${posture} again` }
  }
  return { status: prev.status, regressed: false, event: null }
}
