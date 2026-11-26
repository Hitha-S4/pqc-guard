/**
 * Records access for worker code that acts as the app itself (the analysis
 * job and cron), bypassing member RBAC.
 *
 * This is the same internal RecordRoom tools endpoint `buildCronContext`
 * calls; we wrap it here because the job also needs `records.get` and paged
 * queries, which the cron context does not expose. Never call this from a
 * route with caller-supplied ids without checking the caller first.
 */

import type { Env } from '../../worker'

export interface StoredRow<T> {
  recordId: string
  data: T
  createdBy: string
  createdAt: string
  updatedAt: string
}

export class RecordToolError extends Error {}

export function appRecords(env: Env) {
  const stub = env.RECORD_ROOMS.get(env.RECORD_ROOMS.idFromName(`app:${env.DEEPSPACE_APP_ID}`))

  async function exec<T>(tool: string, params: Record<string, unknown>): Promise<T> {
    const res = await stub.fetch(
      new Request('https://internal/api/tools/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': env.OWNER_USER_ID,
          'X-App-Action': 'true',
        },
        body: JSON.stringify({ tool, params }),
      }),
    )
    const json = (await res.json()) as { success: boolean; data?: T; error?: string }
    if (!json.success) throw new RecordToolError(`${tool} failed: ${json.error ?? 'unknown error'}`)
    return json.data as T
  }

  return {
    async get<T>(collection: string, recordId: string): Promise<StoredRow<T> | null> {
      try {
        const data = await exec<{ record: StoredRow<T> }>('records.get', { collection, recordId })
        return data.record ?? null
      } catch (err) {
        if (err instanceof RecordToolError && /not found/i.test(err.message)) return null
        throw err
      }
    },
    async create<T>(collection: string, data: T, recordId?: string): Promise<void> {
      await exec('records.create', { collection, data, ...(recordId ? { recordId } : {}) })
    },
    async update<T>(collection: string, recordId: string, data: Partial<T>): Promise<void> {
      await exec('records.update', { collection, recordId, data })
    },
  }
}
