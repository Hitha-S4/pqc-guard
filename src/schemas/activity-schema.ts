/**
 * activity — the audit trail for a finding: scan verdicts and triage changes.
 *
 * Append-only for members (no update/delete). The author of a row is the
 * server-stamped `createdBy`, so "who changed this" cannot be forged even
 * though the message text comes from the client.
 */

import type { CollectionSchema } from 'deepspace/schema'

export interface Activity {
  findingId: string
  endpointKey: string
  kind: 'scan' | 'triage' | 'assistant'
  message: string
  scanId?: string
}

export const activitySchema: CollectionSchema = {
  name: 'activity',
  columns: [
    { name: 'findingId', storage: 'text', interpretation: 'plain', required: true },
    { name: 'endpointKey', storage: 'text', interpretation: 'plain', required: true },
    { name: 'kind', storage: 'text', interpretation: { kind: 'select', options: ['scan', 'triage', 'assistant'] }, required: true },
    { name: 'message', storage: 'text', interpretation: 'plain', required: true, maxLength: 500 },
    { name: 'scanId', storage: 'text', interpretation: 'plain' },
  ],
  permissions: {
    viewer: { read: true, create: false, update: false, delete: false },
    member: { read: true, create: true, update: false, delete: false, writableFields: ['findingId', 'endpointKey', 'kind', 'message'] },
    admin: { read: true, create: true, update: false, delete: true },
  },
}
