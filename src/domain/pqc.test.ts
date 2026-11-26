import { describe, expect, it } from 'vitest'
import { classify, lookupGroup, normalizeTlsVersion } from './pqc'

describe('lookupGroup', () => {
  it('recognises names, aliases and IANA codes', () => {
    expect(lookupGroup('X25519MLKEM768')?.kind).toBe('hybrid')
    expect(lookupGroup('x25519_mlkem768')?.name).toBe('X25519MLKEM768')
    expect(lookupGroup('0x11EC')?.name).toBe('X25519MLKEM768')
    expect(lookupGroup('11ec')?.name).toBe('X25519MLKEM768')
    expect(lookupGroup('4588')?.name).toBe('X25519MLKEM768')
    expect(lookupGroup('0x6399')?.kind).toBe('hybrid-draft')
    expect(lookupGroup('MLKEM1024')?.kind).toBe('pqc')
    expect(lookupGroup('prime256v1')?.name).toBe('secp256r1')
    expect(lookupGroup('0017')?.name).toBe('secp256r1')
    expect(lookupGroup('x25519')?.kind).toBe('classical')
    expect(lookupGroup('nonsense')).toBeNull()
    expect(lookupGroup('')).toBeNull()
  })
})

describe('normalizeTlsVersion', () => {
  it('normalises the spellings tools use', () => {
    expect(normalizeTlsVersion('TLS 1.3')).toBe('1.3')
    expect(normalizeTlsVersion('TLSv1.2')).toBe('1.2')
    expect(normalizeTlsVersion('tls1_1')).toBe('1.1')
    expect(normalizeTlsVersion('0x0304')).toBe('1.3')
    expect(normalizeTlsVersion('SSLv3')).toBe('SSLv3')
  })
})

describe('classify', () => {
  const base = { host: 'a.example', port: 443 }

  it('hybrid ML-KEM is quantum-safe and low risk', () => {
    const c = classify({ ...base, tlsVersion: 'TLS 1.3', group: 'X25519MLKEM768' })
    expect(c).toMatchObject({ posture: 'hybrid', risk: 'low', confidence: 'observed' })
  })

  it('pure ML-KEM is pqc', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.3', group: 'MLKEM768' }).posture).toBe('pqc')
  })

  it('the Kyber draft group is hybrid but flagged medium', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.3', group: '0x6399' })).toMatchObject({ posture: 'hybrid', risk: 'medium' })
  })

  it('classical TLS 1.3 is high risk with a config-change remediation', () => {
    const c = classify({ ...base, tlsVersion: 'TLS 1.3', group: 'x25519' })
    expect(c).toMatchObject({ posture: 'classical', risk: 'high' })
    expect(c.remediation).toMatch(/configuration change/)
  })

  it('classical TLS 1.2 must upgrade the protocol first', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.2', group: 'secp256r1' }).remediation).toMatch(/Upgrade to TLS 1.3 first/)
  })

  it('old protocols are legacy/critical regardless of group', () => {
    expect(classify({ ...base, tlsVersion: 'TLSv1.0', group: 'x25519' })).toMatchObject({ posture: 'legacy', risk: 'critical' })
  })

  it('static RSA key transport is legacy/critical', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.2', cipher: 'TLS_RSA_WITH_AES_128_GCM_SHA256' })).toMatchObject({
      posture: 'legacy',
      risk: 'critical',
    })
  })

  it('infers hybrid from a large ClientHello when the group is missing', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.3', clientHelloBytes: 1800 })).toMatchObject({
      posture: 'hybrid',
      confidence: 'inferred',
      risk: 'medium',
    })
  })

  it('reports unknown rather than guessing when nothing identifies the group', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.3', clientHelloBytes: 517 })).toMatchObject({ posture: 'unknown' })
  })

  it('notes post-quantum certificate signatures', () => {
    expect(classify({ ...base, tlsVersion: 'TLS 1.3', group: 'X25519MLKEM768', sigAlg: 'mldsa65' }).pqcSignature).toBe(true)
    expect(classify({ ...base, tlsVersion: 'TLS 1.3', group: 'X25519MLKEM768', sigAlg: 'ecdsa_secp256r1_sha256' }).pqcSignature).toBe(false)
  })
})
