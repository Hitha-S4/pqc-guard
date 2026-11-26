/**
 * Turn an uploaded log into per-endpoint findings.
 *
 * Two input formats:
 *  - Suricata EVE JSON (one JSON object per line, `event_type: "tls"`).
 *    Stock Suricata logs version/SNI but not the negotiated group, so we also
 *    read the extra `tls.named_group` / `tls.cipher_suite` / `tls.sigalg` /
 *    `tls.client_hello_len` fields that a PQC-aware TLS parser can add.
 *  - CSV with a header row (scripts/pqc-scan.sh writes this).
 *
 * Parsing is line-oriented and tolerant: a malformed line is counted and
 * skipped, never fatal, because real logs always have a few.
 */

import { classify, isQuantumSafe, RISK_ORDER, type Classification, type Posture, type TlsObservation } from './pqc'

export type LogFormat = 'eve' | 'csv'

export interface ParseResult {
  observations: TlsObservation[]
  skipped: number
  /** Non-TLS events in an EVE file (alerts, flows, dns...). Ignored, not errors. */
  ignored: number
}

export function detectFormat(text: string): LogFormat {
  const first = text.trimStart()
  return first.startsWith('{') || first.startsWith('[') ? 'eve' : 'csv'
}

function str(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) return v.trim()
  if (typeof v === 'number') return String(v)
  return undefined
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : undefined
}

function fromEve(ev: Record<string, unknown>): TlsObservation | 'ignored' | null {
  if (ev.event_type !== 'tls') return 'ignored'
  const tls = (ev.tls ?? {}) as Record<string, unknown>
  const host = str(tls.sni) ?? str(ev.dest_ip)
  const port = num(ev.dest_port) ?? 443
  if (!host) return null
  return {
    host: host.toLowerCase(),
    ip: str(ev.dest_ip),
    port,
    tlsVersion: str(tls.version),
    group: str(tls.named_group) ?? str(tls.kex_group) ?? str(tls.group),
    cipher: str(tls.cipher_suite) ?? str(tls.cipher),
    sigAlg: str(tls.sigalg) ?? str(tls.signature_algorithm),
    clientHelloBytes: num(tls.client_hello_len),
    timestamp: str(ev.timestamp),
  }
}

export function parseEve(text: string): ParseResult {
  const out: ParseResult = { observations: [], skipped: 0, ignored: 0 }
  const trimmed = text.trim()
  // Accept a JSON array too: people export EVE from SIEMs that way.
  let events: unknown[]
  if (trimmed.startsWith('[')) {
    try {
      events = JSON.parse(trimmed) as unknown[]
    } catch {
      return { ...out, skipped: 1 }
    }
  } else {
    events = []
    for (const line of trimmed.split(/\r?\n/)) {
      if (!line.trim()) continue
      try {
        events.push(JSON.parse(line))
      } catch {
        out.skipped++
      }
    }
  }
  for (const ev of events) {
    if (!ev || typeof ev !== 'object') {
      out.skipped++
      continue
    }
    const obs = fromEve(ev as Record<string, unknown>)
    if (obs === 'ignored') out.ignored++
    else if (obs) out.observations.push(obs)
    else out.skipped++
  }
  return out
}

const CSV_ALIASES: Record<string, keyof TlsObservation> = {
  host: 'host',
  hostname: 'host',
  sni: 'host',
  target: 'host',
  ip: 'ip',
  dest_ip: 'ip',
  port: 'port',
  dest_port: 'port',
  tls_version: 'tlsVersion',
  version: 'tlsVersion',
  protocol: 'tlsVersion',
  group: 'group',
  named_group: 'group',
  kex: 'group',
  key_exchange: 'group',
  cipher: 'cipher',
  cipher_suite: 'cipher',
  sig_alg: 'sigAlg',
  sigalg: 'sigAlg',
  signature: 'sigAlg',
  client_hello_bytes: 'clientHelloBytes',
  timestamp: 'timestamp',
}

/** Minimal RFC 4180 field splitter: handles quotes and escaped quotes. */
function splitCsvLine(line: string): string[] {
  const fields: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      fields.push(cur)
      cur = ''
    } else cur += ch
  }
  fields.push(cur)
  return fields.map((f) => f.trim())
}

export function parseCsv(text: string): ParseResult {
  const out: ParseResult = { observations: [], skipped: 0, ignored: 0 }
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trimStart().startsWith('#'))
  if (lines.length === 0) return out
  const header = splitCsvLine(lines[0]).map((h) => CSV_ALIASES[h.toLowerCase().replace(/\s+/g, '_')])
  if (!header.includes('host')) return { ...out, skipped: lines.length }
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line)
    const row: Partial<Record<keyof TlsObservation, string>> = {}
    header.forEach((key, i) => {
      if (key && cells[i]) row[key] = cells[i]
    })
    if (!row.host) {
      out.skipped++
      continue
    }
    out.observations.push({
      host: row.host.toLowerCase(),
      ip: row.ip,
      port: num(row.port) ?? 443,
      tlsVersion: row.tlsVersion,
      group: row.group,
      cipher: row.cipher,
      sigAlg: row.sigAlg,
      clientHelloBytes: num(row.clientHelloBytes),
      timestamp: row.timestamp,
    })
  }
  return out
}

export function parseLog(text: string, format: LogFormat = detectFormat(text)): ParseResult {
  return format === 'eve' ? parseEve(text) : parseCsv(text)
}

/** One endpoint's verdict after looking at every handshake we saw for it. */
export interface EndpointSummary extends Classification {
  endpointKey: string
  host: string
  ip?: string
  port: number
  tlsVersion?: string
  cipher?: string
  sigAlg?: string
  sessions: number
  protectedSessions: number
  lastSeen?: string
}

export function endpointKeyOf(obs: Pick<TlsObservation, 'host' | 'port'>): string {
  return `${obs.host.toLowerCase()}:${obs.port}`
}

/**
 * Collapse handshakes to one verdict per endpoint.
 *
 * The server's capability is what an operator can fix, so if ANY session to
 * an endpoint negotiated a hybrid/PQC group, the server supports it and the
 * endpoint is classed by its best session; the reason then notes what share
 * of sessions (older clients) still fell back to classical. Otherwise the
 * endpoint takes its worst session, so a legacy fallback is never hidden.
 */
export function summarizeEndpoints(observations: TlsObservation[]): EndpointSummary[] {
  const groups = new Map<string, { obs: TlsObservation; c: Classification }[]>()
  for (const obs of observations) {
    const key = endpointKeyOf(obs)
    const list = groups.get(key) ?? []
    list.push({ obs, c: classify(obs) })
    groups.set(key, list)
  }

  const out: EndpointSummary[] = []
  for (const [endpointKey, list] of groups) {
    const safe = list.filter((x) => isQuantumSafe(x.c.posture))
    const rank = (p: Posture) => ({ pqc: 0, hybrid: 1, unknown: 2, classical: 3, legacy: 4 })[p]
    const pick =
      safe.length > 0
        ? safe.reduce((a, b) => (rank(b.c.posture) < rank(a.c.posture) ? b : a))
        : list.reduce((a, b) => (RISK_ORDER[b.c.risk] < RISK_ORDER[a.c.risk] ? b : a))
    let reason = pick.c.reason
    if (safe.length > 0 && safe.length < list.length) {
      const pct = Math.round(((list.length - safe.length) / list.length) * 100)
      reason += ` ${pct}% of sessions (${list.length - safe.length} of ${list.length}) still negotiated a classical group, most likely older clients.`
    }
    const lastSeen = list
      .map((x) => x.obs.timestamp)
      .filter((t): t is string => Boolean(t))
      .sort()
      .at(-1)
    out.push({
      ...pick.c,
      reason,
      endpointKey,
      host: pick.obs.host,
      ip: pick.obs.ip,
      port: pick.obs.port,
      tlsVersion: pick.obs.tlsVersion,
      cipher: pick.obs.cipher,
      sigAlg: pick.obs.sigAlg,
      sessions: list.length,
      protectedSessions: safe.length,
      lastSeen,
    })
  }
  return out.sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || a.endpointKey.localeCompare(b.endpointKey))
}
