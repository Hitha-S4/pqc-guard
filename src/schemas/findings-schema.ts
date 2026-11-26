/**
 * findings — one row per TLS endpoint (host:port), shared by the whole team.
 *
 * Rows are written only by the analysis job (create: false for everyone), so
 * the crypto verdict is always what a scan actually observed. Members can
 * triage — status, assignee, note — and nothing else (`writableFields`).
 * `uniqueOn: ['endpointKey']` makes "one finding per endpoint" a server-side
 * invariant, not a convention the job has to remember.
 */

import type { CollectionSchema } from 'deepspace/schema'
import type { Confidence, Posture, Risk } from '../domain/pqc'
import type { TriageStatus } from '../domain/reconcile'

export interface Finding {
  endpointKey: string
  host: string
  ip?: string
  port: number
  tlsVersion?: string
  groupName?: string
  cipher?: string
  sigAlg?: string
  posture: Posture
  risk: Risk
  confidence: Confidence
  pqcSignature?: number
  reason: string
  remediation: string
  sessions: number
  protectedSessions: number
  lastSeen?: string
  lastScanId?: string
  status: TriageStatus
  regressed?: number
  assigneeId?: string
  note?: string
}

export const findingsSchema: CollectionSchema = {
  name: 'findings',
  uniqueOn: ['endpointKey'],
  columns: [
    { name: 'endpointKey', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'host', storage: 'text', interpretation: 'plain', required: true },
    { name: 'ip', storage: 'text', interpretation: 'plain' },
    { name: 'port', storage: 'number', interpretation: 'plain' },
    { name: 'tlsVersion', storage: 'text', interpretation: 'plain' },
    { name: 'groupName', storage: 'text', interpretation: 'plain' },
    { name: 'cipher', storage: 'text', interpretation: 'plain' },
    { name: 'sigAlg', storage: 'text', interpretation: 'plain' },
    { name: 'posture', storage: 'text', interpretation: { kind: 'select', options: ['pqc', 'hybrid', 'classical', 'legacy', 'unknown'] } },
    { name: 'risk', storage: 'text', interpretation: { kind: 'select', options: ['critical', 'high', 'medium', 'low'] } },
    { name: 'confidence', storage: 'text', interpretation: { kind: 'select', options: ['observed', 'inferred'] } },
    { name: 'pqcSignature', storage: 'number', interpretation: { kind: 'boolean' } },
    { name: 'reason', storage: 'text', interpretation: 'plain' },
    { name: 'remediation', storage: 'text', interpretation: 'plain' },
    { name: 'sessions', storage: 'number', interpretation: 'plain' },
    { name: 'protectedSessions', storage: 'number', interpretation: 'plain' },
    { name: 'lastSeen', storage: 'text', interpretation: { kind: 'datetime' } },
    { name: 'lastScanId', storage: 'text', interpretation: 'plain' },
    {
      name: 'status',
      storage: 'text',
      interpretation: { kind: 'select', options: ['open', 'in_progress', 'accepted_risk', 'fixed', 'ok'] },
      default: 'open',
    },
    { name: 'regressed', storage: 'number', interpretation: { kind: 'boolean' } },
    { name: 'assigneeId', storage: 'text', interpretation: 'plain' },
    { name: 'note', storage: 'text', interpretation: 'plain', maxLength: 2000 },
  ],
  permissions: {
    viewer: { read: true, create: false, update: false, delete: false },
    member: { read: true, create: false, update: true, delete: false, writableFields: ['status', 'assigneeId', 'note'] },
    admin: { read: true, create: false, update: true, delete: true },
  },
}
