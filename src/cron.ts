/**
 * Scheduled tasks, run by AppCronRoom (worker.ts).
 *
 * sync-guidance: make sure the analyst's NIST reference docs are in the
 * managed knowledge base. The analysis job also calls it after each scan, so
 * a fresh deploy is covered by whichever comes first.
 */

import type { CronTask } from 'deepspace/worker'
import type { Env } from '../worker'
import { ensureGuidance } from './server/guidance'

export const tasks: CronTask[] = [{ name: 'sync-guidance', intervalMinutes: 60 }]

export async function runTask(name: string, env: Env): Promise<void> {
  if (name === 'sync-guidance') {
    const result = await ensureGuidance(env)
    if (result.added.length) console.log(`[cron] sync-guidance added ${result.added.join(', ')}`)
  }
}
