/**
 * Keeps the managed knowledge base's "guidance" folder in sync with the docs
 * bundled in src/guidance/docs.ts. Idempotent: only missing files are added,
 * so it is safe to call from the hourly cron and after every scan.
 */

import { knowledge, KnowledgeError, type KnowledgeItem } from 'deepspace/worker'
import { GUIDANCE_DOCS, GUIDANCE_VERSION } from '../guidance/docs'
import type { Env } from '../../worker'

export const GUIDANCE_FOLDER = `guidance/${GUIDANCE_VERSION}`

function hasFile(items: KnowledgeItem[], file: string): boolean {
  return items.some((i) => i.key === file || i.key.endsWith(`/${file}`))
}

export interface GuidanceSyncResult {
  added: string[]
  present: number
  statuses: Record<string, string>
}

export async function ensureGuidance(env: Env): Promise<GuidanceSyncResult> {
  const kb = knowledge(env).scoped({ folder: GUIDANCE_FOLDER })
  const { items } = await kb.list({ perPage: 50 })
  const added: string[] = []
  for (const doc of GUIDANCE_DOCS) {
    if (hasFile(items, doc.file)) continue
    const text = `# ${doc.title}\n\nSource: ${doc.source}\n\n${doc.body}\n`
    try {
      await kb.add(new File([text], doc.file, { type: 'text/markdown' }))
      added.push(doc.file)
    } catch (err) {
      // One bad upload should not stop the rest; the next sync retries it.
      const code = err instanceof KnowledgeError ? err.code : 'unknown'
      console.error(`[guidance] add ${doc.file} failed (${code}): ${err instanceof Error ? err.message : err}`)
    }
  }
  const statuses: Record<string, string> = {}
  for (const i of items) statuses[i.key] = i.status
  return { added, present: items.length, statuses }
}
