/**
 * Server actions: privileged worker functions behind POST /api/actions/:name.
 *
 * sync-guidance: admin-only. Re-checks the analyst's reference library in
 * the managed knowledge base, adds anything missing, and reports each
 * document's indexing status for the Settings page. The hourly cron does the
 * same thing unattended; this is the "check it now" button.
 *
 * reset-ledger: admin-only. Deletes every scan, finding and activity row so a
 * workspace can start over (used before demos). Uploaded raw logs stay in
 * each uploader's private storage.
 */

import { resolveAppRole, type ActionHandler } from 'deepspace/worker'
import type { Env } from '../../worker'
import { ensureGuidance } from '../server/guidance'

const LEDGER_COLLECTIONS = ['activity', 'findings', 'scans'] as const

async function isAdmin(env: Env, userId: string) {
  return userId === env.OWNER_USER_ID || (await resolveAppRole(env, userId)) === 'admin'
}

export const actions: Record<string, ActionHandler<Env>> = {
  'sync-guidance': async ({ userId, env }) => {
    if (!(await isAdmin(env, userId))) return { success: false, error: 'Only admins can sync the guidance library.' }
    try {
      return { success: true, data: await ensureGuidance(env) }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) }
    }
  },
  'reset-ledger': async ({ userId, env, tools }) => {
    if (!(await isAdmin(env, userId))) return { success: false, error: 'Only admins can clear the ledger.' }
    const deleted: Record<string, number> = {}
    for (const collection of LEDGER_COLLECTIONS) {
      deleted[collection] = 0
      // Page until a query comes back empty; bounded so a bug can't spin forever.
      for (let page = 0; page < 40; page++) {
        const res = await tools.query(collection, { limit: 200 })
        if (!res.success) return { success: false, error: res.error ?? `Could not read ${collection}` }
        const rows = res.data?.records ?? []
        if (rows.length === 0) break
        for (const row of rows) {
          const del = await tools.remove(collection, row.recordId)
          if (!del.success) return { success: false, error: del.error ?? `Could not delete from ${collection}` }
          deleted[collection] += 1
        }
      }
    }
    return { success: true, data: deleted }
  },
}
