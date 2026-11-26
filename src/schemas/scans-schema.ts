/**
 * scans — one row per uploaded TLS log.
 *
 * Members create a scan with the upload's metadata only. Everything the
 * background job computes (status, counts, errors) is outside
 * `writableFields`, so a client can never mark its own scan "done" or forge
 * its numbers: only the job, writing as the app, sets them.
 */

import type { CollectionSchema } from 'deepspace/schema'

export const SCAN_STATUSES = ['queued', 'parsing', 'done', 'error'] as const
export type ScanStatus = (typeof SCAN_STATUSES)[number]

export interface Scan {
  name: string
  format: 'eve' | 'csv'
  fileKey: string
  fileName: string
  sizeBytes: number
  jobId?: string
  status?: ScanStatus
  sessions?: number
  endpoints?: number
  safeEndpoints?: number
  criticalCount?: number
  highCount?: number
  newFindings?: number
  fixedByScan?: number
  regressions?: number
  skipped?: number
  error?: string
  completedAt?: string
}

export const scansSchema: CollectionSchema = {
  name: 'scans',
  columns: [
    { name: 'name', storage: 'text', interpretation: 'plain', required: true, maxLength: 120 },
    { name: 'format', storage: 'text', interpretation: { kind: 'select', options: ['eve', 'csv'] }, required: true },
    { name: 'fileKey', storage: 'text', interpretation: 'plain', required: true },
    { name: 'fileName', storage: 'text', interpretation: 'plain', maxLength: 200 },
    { name: 'sizeBytes', storage: 'number', interpretation: 'plain' },
    { name: 'jobId', storage: 'text', interpretation: 'plain' },
    { name: 'status', storage: 'text', interpretation: { kind: 'select', options: [...SCAN_STATUSES] }, default: 'queued' },
    { name: 'sessions', storage: 'number', interpretation: 'plain' },
    { name: 'endpoints', storage: 'number', interpretation: 'plain' },
    { name: 'safeEndpoints', storage: 'number', interpretation: 'plain' },
    { name: 'criticalCount', storage: 'number', interpretation: 'plain' },
    { name: 'highCount', storage: 'number', interpretation: 'plain' },
    { name: 'newFindings', storage: 'number', interpretation: 'plain' },
    { name: 'fixedByScan', storage: 'number', interpretation: 'plain' },
    { name: 'regressions', storage: 'number', interpretation: 'plain' },
    { name: 'skipped', storage: 'number', interpretation: 'plain' },
    { name: 'error', storage: 'text', interpretation: 'plain' },
    { name: 'completedAt', storage: 'text', interpretation: { kind: 'datetime' } },
  ],
  permissions: {
    viewer: { read: true, create: false, update: false, delete: false },
    member: {
      read: true,
      create: true,
      update: 'own',
      delete: 'own',
      writableFields: ['name', 'format', 'fileKey', 'fileName', 'sizeBytes', 'jobId'],
    },
    admin: { read: true, create: true, update: true, delete: true },
  },
}
