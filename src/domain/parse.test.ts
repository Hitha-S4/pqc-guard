import { describe, expect, it } from 'vitest'
import { detectFormat, parseCsv, parseEve, summarizeEndpoints } from './parse'
import { reconcile } from './reconcile'
import { findingIdFor } from './ids'

const eve = [
  JSON.stringify({ event_type: 'tls', dest_ip: '10.0.0.5', dest_port: 443, timestamp: '2026-11-20T10:00:00Z', tls: { sni: 'API.example.com', version: 'TLS 1.3', named_group: 'X25519MLKEM768' } }),
  JSON.stringify({ event_type: 'tls', dest_ip: '10.0.0.5', dest_port: 443, timestamp: '2026-11-20T11:00:00Z', tls: { sni: 'api.example.com', version: 'TLS 1.3', named_group: 'x25519' } }),
  JSON.stringify({ event_type: 'alert', alert: { signature: 'x' } }),
  'not json',
  JSON.stringify({ event_type: 'tls', dest_ip: '10.0.0.9', dest_port: 8443, tls: { version: 'TLS 1.2', cipher_suite: 'TLS_RSA_WITH_AES_256_CBC_SHA' } }),
].join('\n')

describe('parseEve', () => {
  it('reads TLS events, ignores other event types, counts bad lines', () => {
    const r = parseEve(eve)
    expect(r.observations).toHaveLength(3)
    expect(r.ignored).toBe(1)
    expect(r.skipped).toBe(1)
    expect(r.observations[0]).toMatchObject({ host: 'api.example.com', port: 443, group: 'X25519MLKEM768' })
    expect(r.observations[2]).toMatchObject({ host: '10.0.0.9', port: 8443 })
  })

  it('accepts a JSON array export', () => {
    const arr = `[${eve.split('\n').filter((l) => l.startsWith('{')).join(',')}]`
    expect(parseEve(arr).observations).toHaveLength(3)
  })
})

describe('parseCsv', () => {
  it('maps header aliases and handles quoted fields', () => {
    const csv = ['# comment', 'hostname,port,protocol,named_group,cipher', 'shop.example.com,443,TLSv1.3,X25519MLKEM768,TLS_AES_128_GCM_SHA256', '"legacy, inc.example",443,TLSv1.0,,"AES256-SHA"', ',443,TLSv1.3,x25519,'].join('\n')
    const r = parseCsv(csv)
    expect(r.observations).toHaveLength(2)
    expect(r.skipped).toBe(1)
    expect(r.observations[1]).toMatchObject({ host: 'legacy, inc.example', tlsVersion: 'TLSv1.0', cipher: 'AES256-SHA' })
  })

  it('rejects a file with no host column', () => {
    expect(parseCsv('a,b\n1,2').observations).toHaveLength(0)
  })
})

describe('detectFormat', () => {
  it('detects EVE vs CSV', () => {
    expect(detectFormat(eve)).toBe('eve')
    expect(detectFormat('host,port\n')).toBe('csv')
  })
})

describe('summarizeEndpoints', () => {
  it('classes a server by its best session and reports the classical share', () => {
    const [legacy, api] = summarizeEndpoints(parseEve(eve).observations)
    expect(legacy).toMatchObject({ endpointKey: '10.0.0.9:8443', posture: 'legacy', risk: 'critical' })
    expect(api).toMatchObject({ endpointKey: 'api.example.com:443', posture: 'hybrid', sessions: 2, protectedSessions: 1 })
    expect(api.reason).toMatch(/50% of sessions/)
    expect(api.lastSeen).toBe('2026-11-20T11:00:00Z')
  })

  it('takes the worst session when no session is quantum-safe', () => {
    const [s] = summarizeEndpoints([
      { host: 'x', port: 443, tlsVersion: 'TLS 1.3', group: 'x25519' },
      { host: 'x', port: 443, tlsVersion: 'TLS 1.0', group: 'x25519' },
    ])
    expect(s.posture).toBe('legacy')
  })
})

describe('reconcile', () => {
  it('opens new unsafe endpoints and auto-closes new safe ones', () => {
    expect(reconcile(null, 'classical').status).toBe('open')
    expect(reconcile(null, 'hybrid').status).toBe('ok')
  })
  it('marks in-progress work fixed once a scan verifies it', () => {
    expect(reconcile({ status: 'in_progress', posture: 'classical' }, 'hybrid')).toMatchObject({ status: 'fixed', regressed: false })
  })
  it('reopens a fixed finding that regresses', () => {
    expect(reconcile({ status: 'fixed', posture: 'hybrid' }, 'classical')).toMatchObject({ status: 'open', regressed: true })
  })
  it('keeps human decisions otherwise', () => {
    expect(reconcile({ status: 'accepted_risk', posture: 'classical' }, 'classical')).toMatchObject({ status: 'accepted_risk', event: null })
  })
})

describe('findingIdFor', () => {
  it('is deterministic and does not collide on punctuation', () => {
    expect(findingIdFor('A.example:443')).toBe(findingIdFor('a.example:443'))
    expect(findingIdFor('a.b:443')).not.toBe(findingIdFor('a-b:443'))
  })
})

describe('bundled demo data', () => {
  it('classifies the sample EVE log into every posture', async () => {
    const text = (await import('../../public/samples/demo-eve.json?raw')).default
    const parsed = parseEve(text)
    expect(parsed.skipped).toBe(0)
    const summary = summarizeEndpoints(parsed.observations)
    const by = Object.fromEntries(summary.map((s) => [s.endpointKey, s.posture]))
    expect(summary).toHaveLength(15)
    expect(by['legacy-erp.corp.northwind.test:8443']).toBe('legacy')
    expect(by['hr-portal.corp.northwind.test:443']).toBe('legacy')
    expect(by['auth.northwind.test:443']).toBe('classical')
    expect(by['vault.ops.northwind.test:8200']).toBe('pqc')
    expect(by['files.northwind.test:443']).toBe('hybrid')
    expect(by['10.40.0.7:5671']).toBe('unknown')
    expect(new Set(summary.map((s) => s.posture))).toEqual(new Set(['legacy', 'classical', 'unknown', 'hybrid', 'pqc']))
  })
})
