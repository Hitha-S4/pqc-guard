/**
 * The PQC analyst's tools. One definition serves both surfaces registered in
 * worker.ts: the in-app chat dock and the local MCP bridge (`deepspace agent
 * tools`).
 *
 * Every record read/write goes through `executor`, which runs as the calling
 * user, so the collections' RBAC is the security boundary: the analyst can
 * only triage fields a member could change by hand (`writableFields` on
 * findings), and never forge a crypto verdict. Guidance search goes to the
 * app's managed knowledge base.
 *
 * Design: a few purpose-built tools instead of generic record CRUD, so the
 * model gets pre-aggregated, citation-ready results and cannot wander into
 * collections it has no business editing.
 */

import { jsonSchema, tool } from 'ai'
import type { ToolSet } from 'ai'
import { z } from 'zod/v4'
import { BUILT_IN_TOOLS, applyAiToolDefaults, knowledge } from 'deepspace/worker'
import type { AgentToolContext, CollectionSchema, ToolSchema } from 'deepspace/worker'
import { findingIdFor } from '../domain/ids'
import { POSTURE_LABEL, RISK_ORDER, type Posture, type Risk } from '../domain/pqc'
import { TRIAGE_STATUSES, type TriageStatus } from '../domain/reconcile'
import { GUIDANCE_DOCS } from '../guidance/docs'
import type { Finding } from '../schemas/findings-schema'
import type { Scan } from '../schemas/scans-schema'
import type { Activity } from '../schemas/activity-schema'
import { GUIDANCE_FOLDER } from '../server/guidance'
import type { Env } from '../../worker'

type ToolExecutor = (toolName: string, params: Record<string, unknown>) => Promise<unknown>

/** Read-only generic tools kept for flexibility (and for local agents). */
const ALLOWED_BUILT_INS = ['schema.list', 'schema.describe', 'records.query', 'records.get', 'user.current']

// ============================================================================
// System prompt
// ============================================================================

export function buildSystemPrompt(appName: string, _schemas: CollectionSchema[]): string {
  return `You are the security analyst inside "${appName}", a team workspace that tracks how ready an organization's TLS endpoints are for post-quantum cryptography.

Your data:
- findings: one row per TLS endpoint (host:port) with posture (pqc, hybrid, classical, legacy, unknown), risk, negotiated group, TLS version, reason, remediation, and the team's triage status/assignee/note.
- scans: uploaded TLS logs and what each one found.
- A reference library of NIST and IETF post-quantum guidance, reachable only through search_guidance.

How to work (plan, gather, verify, answer):
1. Plan which tools answer the question. Start broad questions with posture_overview.
2. Gather facts with tools. Never state a number, host, group or date you did not get from a tool in this conversation.
3. For any claim about standards, timelines, algorithms or how to fix something, call search_guidance and base the claim on what it returns.
4. Verify before answering: if a tool result contradicts what you were about to say, trust the tool.
5. Answer concisely. Cite every factual claim inline: endpoints as [host:port] and guidance as [doc: file-name.md]. If the data or the library does not cover something, say so plainly instead of guessing.

Triage writes:
- You may change a finding's status, or add a note, with update_finding_triage, but only when the user explicitly asks. State exactly what you changed afterwards.
- Never mark a finding fixed because someone says it is fixed. Fixed means a scan observed a quantum-safe group; suggest a rescan instead, or use accepted_risk with a note if they choose to accept it.
- If a write is denied, tell the user plainly; do not retry.

Domain reminders: the key exchange decides "harvest now, decrypt later" exposure; a classical certificate signature is lower urgency. Hybrid groups such as X25519MLKEM768 need TLS 1.3.`
}

// ============================================================================
// Helpers
// ============================================================================

interface Row<T> {
  recordId: string
  data: T
  createdBy?: string
  updatedAt?: string
}

async function run<T>(executor: ToolExecutor, toolName: string, params: Record<string, unknown>): Promise<T> {
  const res = (await executor(toolName, params)) as { success?: boolean; data?: T; error?: string }
  if (!res?.success) throw new Error(res?.error ?? `${toolName} failed`)
  return res.data as T
}

/** Page through a collection (the room caps each page) up to `max` rows. */
async function queryAll<T>(
  executor: ToolExecutor,
  collection: string,
  where?: Record<string, unknown>,
  max = 1000,
): Promise<Row<T>[]> {
  const out: Row<T>[] = []
  let offset: number | undefined = 0
  while (offset !== undefined && out.length < max) {
    const page: { records: Row<T>[]; nextOffset?: number } = await run(executor, 'records.query', {
      collection,
      ...(where && Object.keys(where).length ? { where } : {}),
      limit: 100,
      offset,
    })
    out.push(...page.records)
    offset = page.nextOffset
  }
  return out
}

function compact(f: Row<Finding>) {
  const d = f.data
  return {
    endpoint: d.endpointKey,
    posture: d.posture,
    risk: d.risk,
    confidence: d.confidence,
    tls: d.tlsVersion || undefined,
    group: d.groupName || undefined,
    status: d.status,
    regressed: d.regressed ? true : undefined,
    assigneeId: d.assigneeId || undefined,
    sessions: d.sessions,
    protectedSessions: d.protectedSessions,
  }
}

const postureEnum = z.enum(['pqc', 'hybrid', 'classical', 'legacy', 'unknown'])
const riskEnum = z.enum(['critical', 'high', 'medium', 'low'])
const statusEnum = z.enum(TRIAGE_STATUSES as [TriageStatus, ...TriageStatus[]])

// ============================================================================
// Tools
// ============================================================================

export function buildTools(executor: ToolExecutor, context?: AgentToolContext<Env>): ToolSet {
  const tools: ToolSet = {}

  for (const def of BUILT_IN_TOOLS) {
    if (!ALLOWED_BUILT_INS.includes(def.name)) continue
    tools[def.name.replace('.', '_')] = tool({
      description: def.description,
      inputSchema: buildInputSchema(def),
      execute: async (params: Record<string, unknown>) => executor(def.name, applyAiToolDefaults(def.name, params)),
    })
  }

  tools.posture_overview = tool({
    description:
      'Summarize the whole estate: endpoint counts by posture, risk and triage status, the share of endpoints that are quantum-safe, open critical/high endpoints, regressions, and the latest scans. Call this first for broad questions.',
    inputSchema: z.object({}),
    execute: async () => {
      const findings = await queryAll<Finding>(executor, 'findings')
      const scans = await queryAll<Scan>(executor, 'scans', undefined, 200)
      const count = <K extends string>(key: (f: Finding) => K) =>
        findings.reduce<Record<string, number>>((acc, f) => {
          const k = key(f.data)
          acc[k] = (acc[k] ?? 0) + 1
          return acc
        }, {})
      const safe = findings.filter((f) => f.data.posture === 'pqc' || f.data.posture === 'hybrid').length
      const urgent = findings
        .filter((f) => (f.data.risk === 'critical' || f.data.risk === 'high') && f.data.status !== 'fixed' && f.data.status !== 'accepted_risk')
        .sort((a, b) => RISK_ORDER[a.data.risk] - RISK_ORDER[b.data.risk])
      return {
        endpoints: findings.length,
        quantumSafeShare: findings.length ? Math.round((safe / findings.length) * 100) / 100 : null,
        byPosture: count((f) => f.posture),
        byRisk: count((f) => f.risk),
        byStatus: count((f) => f.status),
        urgentOpen: urgent.slice(0, 15).map(compact),
        urgentOpenTotal: urgent.length,
        regressions: findings.filter((f) => f.data.regressed).map((f) => f.data.endpointKey),
        latestScans: scans
          .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
          .slice(0, 5)
          .map((s) => ({
            name: s.data.name,
            status: s.data.status,
            endpoints: s.data.endpoints,
            sessions: s.data.sessions,
            newFindings: s.data.newFindings,
            fixedByScan: s.data.fixedByScan,
            regressions: s.data.regressions,
            completedAt: s.data.completedAt,
          })),
      }
    },
  })

  tools.list_findings = tool({
    description:
      'List endpoint findings, most urgent first, filtered by posture, risk, triage status and/or a host substring. Returns compact rows; use get_finding for the full reasoning and history of one endpoint.',
    inputSchema: z.object({
      posture: postureEnum.optional(),
      risk: riskEnum.optional(),
      status: statusEnum.optional(),
      hostContains: z.string().max(100).optional().describe('Case-insensitive substring of the host name'),
      limit: z.number().int().min(1).max(50).optional().describe('Default 20'),
    }),
    execute: async ({ posture, risk, status, hostContains, limit }) => {
      const where: Record<string, unknown> = {}
      if (posture) where.posture = posture
      if (risk) where.risk = risk
      if (status) where.status = status
      let rows = await queryAll<Finding>(executor, 'findings', where)
      if (hostContains) rows = rows.filter((r) => r.data.host.includes(hostContains.toLowerCase()))
      rows.sort((a, b) => RISK_ORDER[a.data.risk as Risk] - RISK_ORDER[b.data.risk as Risk] || b.data.sessions - a.data.sessions)
      return { total: rows.length, findings: rows.slice(0, limit ?? 20).map(compact) }
    },
  })

  tools.get_finding = tool({
    description: 'Full detail for one endpoint: verdict, reason, remediation, triage state and its activity history.',
    inputSchema: z.object({ endpointKey: z.string().describe('host:port, e.g. "api.example.com:443"') }),
    execute: async ({ endpointKey }) => {
      const id = findingIdFor(endpointKey)
      const res = (await executor('records.get', { collection: 'findings', recordId: id })) as {
        success?: boolean
        data?: { record: Row<Finding> }
      }
      if (!res?.success || !res.data?.record) return { error: `No finding for ${endpointKey}. Use list_findings to see known endpoints.` }
      const history = await queryAll<Activity>(executor, 'activity', { findingId: id }, 50)
      const d = res.data.record.data
      return {
        ...d,
        postureLabel: POSTURE_LABEL[d.posture as Posture],
        pqcSignature: Boolean(d.pqcSignature),
        regressed: Boolean(d.regressed),
        history: history
          .sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? ''))
          .map((h) => ({ kind: h.data.kind, message: h.data.message, by: h.createdBy, at: h.updatedAt })),
      }
    },
  })

  tools.search_guidance = tool({
    description:
      'Search the reference library of post-quantum guidance (FIPS 203/204/205, NIST IR 8547 timeline, hybrid TLS groups, harvest-now-decrypt-later prioritization, migration playbook). Returns passages with the file name to cite.',
    inputSchema: z.object({ query: z.string().min(2).max(500) }),
    execute: async ({ query }) => {
      if (!context) return { error: 'Guidance search is unavailable on this surface.' }
      const { chunks } = await knowledge(context.env).search(query, {
        folder: GUIDANCE_FOLDER,
        mode: 'hybrid',
        limit: 5,
      })
      if (chunks.length === 0) {
        return {
          passages: [],
          note: 'No matching passages. The library may still be indexing after a fresh deploy; available docs: ' +
            GUIDANCE_DOCS.map((d) => d.file).join(', '),
        }
      }
      return {
        passages: chunks.map((c) => {
          const file = (c.filename ?? c.key ?? '').split('/').pop() ?? ''
          const doc = GUIDANCE_DOCS.find((d) => d.file === file)
          return { cite: file, title: doc?.title, source: doc?.source, score: Math.round(c.score * 100) / 100, text: c.text }
        }),
      }
    },
  })

  tools.update_finding_triage = tool({
    description:
      "Change a finding's triage status and/or append a note, on the user's explicit request only. Logs the change to the finding's activity history.",
    inputSchema: z.object({
      endpointKey: z.string(),
      status: statusEnum.optional(),
      note: z.string().max(500).optional().describe('Appended to the existing note'),
    }),
    execute: async ({ endpointKey, status, note }) => {
      if (!status && !note) return { error: 'Nothing to change: pass a status, a note, or both.' }
      const id = findingIdFor(endpointKey)
      const current = (await executor('records.get', { collection: 'findings', recordId: id })) as {
        success?: boolean
        data?: { record: Row<Finding> }
      }
      if (!current?.success || !current.data?.record) return { error: `No finding for ${endpointKey}.` }
      const prev = current.data.record.data
      const patch: Partial<Finding> = {}
      if (status) patch.status = status
      if (note) patch.note = prev.note ? `${prev.note}\n${note}` : note
      await run(executor, 'records.update', { collection: 'findings', recordId: id, data: patch })
      const parts = [status && `status ${prev.status} → ${status}`, note && `note: "${note}"`].filter(Boolean)
      await run(executor, 'records.create', {
        collection: 'activity',
        data: { findingId: id, endpointKey, kind: 'assistant', message: `Assistant (on request): ${parts.join('; ')}`.slice(0, 500) },
      })
      return { ok: true, endpointKey, changed: parts }
    },
  })

  return tools
}

// ============================================================================
// Built-in ToolSchema params → Zod validator + provider JSON Schema
// ============================================================================

function buildInputSchema(def: ToolSchema) {
  const shape: Record<string, z.ZodTypeAny> = {}
  for (const [name, param] of Object.entries(def.params)) {
    let s: z.ZodTypeAny
    switch (param.type) {
      case 'string':
        s = z.string()
        break
      case 'number':
        s = z.number()
        break
      case 'boolean':
        s = z.boolean()
        break
      case 'object':
        s = z.record(z.string(), z.unknown())
        break
      case 'array':
        s = z.array(z.unknown())
        break
    }
    if (param.description) s = s.describe(param.description)
    if (!param.required) s = s.optional()
    shape[name] = s
  }
  const validator = z.object(shape)
  return jsonSchema<Record<string, unknown>>(z.toJSONSchema(validator) as Parameters<typeof jsonSchema>[0], {
    validate: async (value) => {
      const result = await validator.safeParseAsync(value)
      return result.success ? { success: true, value: result.data } : { success: false, error: result.error }
    },
  })
}
