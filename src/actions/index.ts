/**
 * Server actions: privileged worker functions behind POST /api/actions/:name.
 *
 * sync-guidance: admin-only. Re-checks the analyst's reference library in
 * the managed knowledge base, adds anything missing, and reports each
 * document's indexing status for the Settings page. The hourly cron does the
 * same thing unattended; this is the "check it now" button.
 */

import { resolveAppRole, type ActionHandler } from 'deepspace/worker'
import type { Env } from '../../worker'
import { ensureGuidance } from '../server/guidance'

export const actions: Record<string, ActionHandler<Env>> = {
  'sync-guidance': async ({ userId, env }) => {
    const role = userId === env.OWNER_USER_ID ? 'admin' : await resolveAppRole(env, userId)
    if (role !== 'admin') return { success: false, error: 'Only admins can sync the guidance library.' }
    try {
      return { success: true, data: await ensureGuidance(env) }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) }
    }
  },
}
